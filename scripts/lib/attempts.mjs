import { Stall } from './chrome.mjs';
import { diagnose, measureSpeed } from './diagnosis.mjs';

// How often a check is tried again, and for how many of them. If more stall, it is no accident.
const mostRepeats = 3, mostRepeated = 2;

const escape = (text) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
const escapeTitle = (text) => escape(text).replaceAll(':', '%3A').replaceAll(',', '%2C');

// Decides which checks are tried again, and keeps what is known about their first attempts.
//
// Only a check that did not get done in time gets another attempt, in a new Chrome and after
// all others. One whose result is wrong fails at once, and so does one whose page has reported a
// problem: that is a fault of the page, even if it does not show every time.
export async function createAttempts({ log = console.log, examine = diagnose, speed = measureSpeed, onGitHub = process.env.GITHUB_ACTIONS === 'true' } = {}) {
  const before = await speed();
  const stalls = new Map(), recovered = [];
  return {
    // Reports why a check has stalled. Returns whether it gets another attempt. `page` has to be
    // open still, if there is one, and `problems` are those that it has reported.
    async isRepeated(name, error, page, problems = []) {
      if (!(error instanceof Stall)) return false;
      const report = await examine(page, before);
      for (const line of report) log(`    ${line}`);
      if (problems.length) return false;
      if (!stalls.has(name)) {
        if (stalls.size >= mostRepeated) return false;
        stalls.set(name, []);
      }
      const reports = stalls.get(name);
      reports.push([`Attempt ${reports.length + 1}: ${error.message}`, ...report].join('\n'));
      if (reports.length > mostRepeats) return false;
      log(`    It is tried again later (${reports.length} of ${mostRepeats}).`);
      return true;
    },
    // Has to be called for a check that has passed. Returns what is to be said about it.
    pass(name) {
      const reports = stalls.get(name);
      if (!reports) return '';
      const attempt = `attempt ${reports.length + 1}`;
      recovered.push(`${name} (${attempt})`);
      // GitHub shows this on the page of the run, although the run has passed.
      if (onGitHub) log(`::warning title=${escapeTitle(`${name} passed only at ${attempt}`)}::${escape(reports.join('\n'))}`);
      return `, ${attempt}`;
    },
    // The end of the last line of all.
    get summary() {
      return recovered.length ? `, but not at once: ${recovered.join(', ')}` : '';
    },
  };
}
