// What the page reads from the runtime's trace. Each visitor message opens a top-level "run"
// span, and a message sent while a turn still runs is noted as "steering": at either, the
// page clears the claim ledger, so an earlier request's results never look like this one's.
// After a message sent mid-turn, the turn still holds the offers asked for before it (the
// runtime asks each institution once per turn), so the page shows no results for the rest
// of that turn: they would answer the request the visitor has just replaced.
// The trace also notes which site each sly_data field came from; the page keeps that for
// the turn, so the offers check can tell an institution's own offer from a field another
// site wrote in its name.

/**
 * Follows the turns of the assistant on this page.
 */
export class Turn {
  static listeners = [];
  static received = new Map();
  static changed = false;

  /**
   * Call a function at each new message: listener(midTurn), midTurn true for a message sent
   * while a turn still runs.
   */
  static onStart(listener) {
    Turn.listeners.push(listener);
  }

  /**
   * Handle one trace event.
   *
   * :param event: The trace event (the CustomEvent's detail).
   */
  static handle(event) {
    if (!event) {
      return;
    }
    const newRun = event.phase === "start" && event.kind === "run" && !event.parent;
    const midTurn = event.kind === "steering" && event.state === "received";
    if (newRun) {
      Turn.received = new Map();
      Turn.changed = false;
    }
    if (midTurn) {
      Turn.changed = true;
    }
    if (newRun || midTurn) {
      for (const listener of Turn.listeners) listener(midTurn);
      return;
    }
    if (event.kind === "sly_data_accepted" && Array.isArray(event.keys)) {
      for (const key of event.keys) {
        Turn.received.set(key, [...(Turn.received.get(key) || []), String(event.peerOrigin)]);
      }
    }
  }

  /**
   * The sites that sent a sly_data field in this turn, one entry per time it was accepted.
   *
   * :param key: The field's name.
   * :return: Hosts, as the runtime's trace names them.
   */
  static senders(key) {
    return Turn.received.get(key) || [];
  }

  /**
   * Start following the trace once the runtime has booted.
   */
  static start() {
    const attach = () => {
      const trace = globalThis.window?.__nsweb?.trace;
      if (!trace) {
        return false;
      }
      trace.addEventListener("event", (event) => Turn.handle(event.detail));
      return true;
    };
    if (attach()) {
      return;
    }
    const timer = setInterval(() => {
      if (attach()) clearInterval(timer);
    }, 50);
  }
}
