import test from "node:test";
import assert from "node:assert/strict";
const { csvCell, participantsCsv } = await import(new URL("../../../beacon/src/lib/participant-csv.ts", import.meta.url).href);

test("participant CSV preserves Unicode, quotes and newlines and prevents disguised formula injection", () => {
  assert.equal(csvCell('नमस्ते, "team"\nnext'), '"नमस्ते, ""team""\nnext"');
  for (const formula of ["=1+1", "+cmd", "-cmd", "@SUM(A1)", "   =1+1", "\t=1+1", "\r=1+1", "\n=1+1"]) {
    assert.ok(csvCell(formula).startsWith('"\''));
  }
  const output = participantsCsv([{ id: 1, eventId: 1, memberId: 1, teamId: null, teamName: null,
    name: "Test व्यक्ति", email: "person@example.invalid", registeredAt: "2030-01-01T00:00:00.000Z" }]);
  assert.ok(output.startsWith('\uFEFF"Name","Email","Team","Registered at (IST)"\r\n'));
  assert.ok(output.includes('"Test व्यक्ति","person@example.invalid","","01/01/2030, 05:30 IST"'));
  assert.ok(output.endsWith("\r\n"));
  assert.equal(participantsCsv([]).split("\r\n").length, 2);
});
