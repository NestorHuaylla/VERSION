import test from 'node:test';
import assert from 'node:assert/strict';
import { getTooltipPositionClasses } from './MinimalTooltip';

test('getTooltipPositionClasses computes vertical and horizontal classes accurately', () => {
  assert.equal(getTooltipPositionClasses('top', 'center'), 'bottom-full mb-2.5 left-1/2');
  assert.equal(getTooltipPositionClasses('top', 'end'), 'bottom-full mb-2.5 right-0');
  assert.equal(getTooltipPositionClasses('top', 'start'), 'bottom-full mb-2.5 left-0');
  assert.equal(getTooltipPositionClasses('bottom', 'center'), 'top-full mt-2.5 left-1/2');
  assert.equal(getTooltipPositionClasses('bottom', 'end'), 'top-full mt-2.5 right-0');
  assert.equal(getTooltipPositionClasses('bottom', 'start'), 'top-full mt-2.5 left-0');
});
