import { INVALID_WINDOW_MS, MAX_INVALID_PER_WINDOW, MAX_MESSAGES_PER_WINDOW, MESSAGE_WINDOW_MS } from '../../shared/config/network.js'

export class ConnectionTraffic {
  private messages = 0
  private windowAt = -Infinity
  private invalid = 0
  private invalidAt = -Infinity

  accept(now: number) {
    if (now - this.windowAt >= MESSAGE_WINDOW_MS) { this.messages = 0; this.windowAt = now }
    return ++this.messages <= MAX_MESSAGES_PER_WINDOW
  }
  malformed(now: number) {
    if (now - this.invalidAt >= INVALID_WINDOW_MS) { this.invalid = 0; this.invalidAt = now }
    return ++this.invalid >= MAX_INVALID_PER_WINDOW
  }
}
