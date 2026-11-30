export class ProfileTap {
  private last?: { id: number; x: number; y: number; time: number }
  accept(id: number, own: boolean, x: number, y: number, time: number) {
    const last = this.last
    if (own || (last?.id === id && time - last.time <= 350 && Math.hypot(x - last.x, y - last.y) <= 24)) {
      this.last = undefined
      return true
    }
    this.last = { id, x, y, time }
    return false
  }
  clear() { this.last = undefined }
}
