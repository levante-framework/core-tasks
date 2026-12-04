import { testAfc } from './helpers.cy.js';

// The served demo launches with no firekit and demoMode on, so a full run must
// never reach Firestore.
const url = 'http://localhost:8080/?dev=true&task=egma-math&maxTime=1&lng=en-US';

describe('demo mode', () => {
  it('plays a full run without any Firestore request', () => {
    cy.intercept('https://firestore.googleapis.com/**').as('firestore');
    cy.visit(url);
    testAfc('alt', '.secondary, .image-medium, .primary');
    cy.get('@firestore.all').should('have.length', 0);
  });
});
