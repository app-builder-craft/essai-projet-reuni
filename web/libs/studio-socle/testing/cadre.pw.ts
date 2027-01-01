import { test } from '@playwright/test';
import { casesOf, playCase } from '../../../.atelier/support/pages/frame.mjs';
import { readExamples } from '../../../.atelier/support/pages/read-plan.mjs';
import { readSubject } from '../../../.atelier/support/pages/product.mjs';

for (const name of casesOf('none')) {
    test('Cadre ' + name, async ({ browser }) => {
        const subject = readSubject('studio');
        await playCase(browser, name, subject, await readExamples(subject));
    });
}
