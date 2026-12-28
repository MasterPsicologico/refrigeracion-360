import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../src/components/TeamExperience.css',import.meta.url),'utf8');
test('the Team theme only affects the app while the Team tab is visible',()=>{
 const teamShellRules=css.split(/\r?\n/).filter(line=>line.includes('.app:has(')&&line.includes('.team-premium-screen'));
 assert.ok(teamShellRules.length>=8,'expected the Team shell theme rules to remain present');
 assert.ok(teamShellRules.every(line=>line.includes('.persistent-tab-panel:not([hidden]) .team-premium-screen')),'all global Team theme selectors must require the visible tab panel');
 assert.ok(!css.includes('.app:has(.team-premium-screen)'),'unscoped Team shell selector must not remain');
});
