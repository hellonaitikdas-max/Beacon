import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SPEC, generateRooms, mergeNames, splitList } from './venues';

test('the requested three blocks and five-by-five floors use campus room labels', () => {
  const result = generateRooms(DEFAULT_SPEC);
  assert.equal(result.error, null);
  assert.equal(result.names.length, 75);
  assert.equal(result.names[0], 'A101');
  assert.ok(result.names.includes('A501'));
  assert.ok(result.names.includes('B304'));
  assert.equal(result.names.at(-1), 'C505');
  assert.equal(new Set(result.names).size, 75);
});

test('ground floors, invalid counts and venue queue duplication are handled', () => {
  assert.deepEqual(generateRooms({ blocks: 'A', floors: '1', rooms: '2', startFloor: '0' }).names, ['AG01', 'AG02']);
  for (const invalid of [{ floors: '0' }, { rooms: '1.5' }, { startFloor: '-1' }, { blocks: '' }, { floors: '50', rooms: '99' }]) {
    const result = generateRooms({ ...DEFAULT_SPEC, ...invalid });
    assert.ok(result.error);
    assert.deepEqual(result.names, []);
  }
  assert.deepEqual(splitList(' Audi, Robotics   Lab\nAtrium '), ['Audi', 'Robotics Lab', 'Atrium']);
  assert.deepEqual(mergeNames(['A101', 'Audi'], ['a101', 'audi', 'B304']), ['A101', 'Audi', 'B304']);
});
