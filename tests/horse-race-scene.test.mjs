import test from 'node:test';
import assert from 'node:assert/strict';
import { racePosition } from '../src/lib/horse-race-scene.ts';
test('every possible finish ordering is preserved by the animation', () => {
  function check(a) {
    if (a.length === 6) {
      const rendered=[1,2,3,4,5,6].sort((x,y)=>racePosition(1,y-1,a.indexOf(y))-racePosition(1,x-1,a.indexOf(x)));
      assert.deepEqual(rendered,a);
      assert.ok(a.every(h=>racePosition(1,h-1,a.indexOf(h))>=50));
      return;
    }
    for (let i=1;i<=6;i++) if (!a.includes(i)) check([...a,i]);
  }
  check([]);
});
