export type ShelfTestBook = {
  id: string
  group: string
  title: string
  year: string
  volume: string
  /** 0 is the lower shelf, 1 is the middle shelf. */
  shelf: 0 | 1
  tint: number
  yaw: number
  lean: number
  /**
   * Spine thickness relative to the hardcover model.
   * 1 keeps the model thickness. The shelf does not stretch this to fill the bay.
   */
  width: number
  /**
   * Height relative to the hardcover model. Cover depth follows this.
   * 1 keeps the model height.
   */
  height: number
}

/** Left to right on the middle shelf. Width and height are the authored size. */
export const shelfTestBooks: ShelfTestBook[] = [
  { id: 'greenhouse', group: '圖鑑', title: '溫室圖鑑', year: '2025', volume: 'Volume I', shelf: 1, tint: 0x8d5a3c, yaw: 0, lean: 0, width: 1, height: 1 },
  { id: 'specimens', group: '標本', title: '層架標本', year: '2024', volume: 'Volume II', shelf: 1, tint: 0x2f6b56, yaw: 0, lean: 0, width: 0.55, height: 1 },
  { id: 'night', group: '夜讀', title: '夜讀手記', year: '2023', volume: 'Volume III', shelf: 1, tint: 0xa33b4e, yaw: 0, lean: 0, width: 0.82, height: 1 },
]
