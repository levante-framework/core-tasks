import { taskStore } from '../../../taskStore';
import { Logger } from '../../../utils';
import { jsPsych } from '../../taskSetup';
import { loader, PageAudioHandler } from '../helpers';

function addSpinner() {
  const stimContainer = document.getElementById('stim-container');
  if (!stimContainer) {
    return;
  }

  stimContainer.innerHTML = loader;
}

const earlyStopMessage = {
  timeOut: 'Task finished: user reached max time',
  errorOut: 'Task finished: user reached max incorrect answers',
  blockExhausted: 'Task finished: no items left in the block and theta is below the next block',
} as const;

export function finishTaskEarly(effectiveStoppingRule: keyof typeof earlyStopMessage) {
  taskStore('effectiveStoppingRule', effectiveStoppingRule);

  const t = taskStore().translations;
  setTimeout(() => {
    const handleExit = (event: Event) => {
      if (event.type === 'click') {
        const buttonId = (event.target as HTMLElement)?.id;
        if (buttonId === 'exit-button') {
          taskStore('taskComplete', true);
          window.removeEventListener('click', handleExit);
          window.removeEventListener('keydown', handleExit);

          addSpinner();
        }
      } else if (event.type === 'keydown') {
        taskStore('taskComplete', true);
        window.removeEventListener('keydown', handleExit);
        window.removeEventListener('click', handleExit);

        addSpinner();
      }
    };
    window.addEventListener('click', handleExit);
    window.addEventListener('keydown', handleExit);
    const logger = Logger.getInstance();
    logger.capture(earlyStopMessage[effectiveStoppingRule], {
      taskName: taskStore().task,
      taskFinished: taskStore().taskComplete,
    });
  }, 50); // delay so that previous key presses are not captured

  jsPsych.endExperiment(
    `<div id="stim-container" class='lev-stimulus-container'>
            <div class='lev-row-container instruction'>
                <h1>${t.taskFinished}</h1>
            </div>
            <footer>${t.generalFooter}</footer>
            <button id="exit-button" class="primary" style="margin-top:5%">${t.generalExit}</button>
        </div>`,
    PageAudioHandler.playAudio('taskFinished'),
  );
}
