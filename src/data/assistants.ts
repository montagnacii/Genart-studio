export type AssistantGalleryItem = {
  src: string
  label: string
  alt: string
}

export type AssistantLink = {
  label: string
  to: string
}

export type AssistantProfile = {
  id: string
  name: string
  codename: string
  role: string
  status: 'active' | 'planned'
  tagline: string
  description: string
  gallery: AssistantGalleryItem[]
  responsibilities: string[]
  integrations: string[]
  links: AssistantLink[]
}

export const assistants: AssistantProfile[] = [
  {
    id: 'museai',
    name: 'MuseAI',
    codename: 'Daily Theme & Inspiration Curator',
    role: '每日主題策劃與生圖企劃助手',
    status: 'active',
    tagline: '為溫室工作室發想每日創作靈感、角色排程與文章標題。',
    description:
      'MuseAI 是接通 Genart Studio Agent API 的第一位專屬小助手，負責依據站內提示詞統計與畫廊脈絡，每日提出創作主題、安排驗證角色並自動銜接生圖與記事本紀錄。',
    gallery: [
      {
        src: '/assistants/museai-portrait.webp',
        label: '形象照',
        alt: 'MuseAI 角色形象照',
      },
      {
        src: '/assistants/museai-conservatory.webp',
        label: '溫室日常',
        alt: 'MuseAI 在溫室圖書館書桌旁的日常插畫',
      },
    ],
    responsibilities: [
      '每日發想創作主題、企劃理由與多組構圖提示詞（Prompts）',
      '從角色池指派當日角色並追蹤審圖回饋與偏好權重',
      '透過 /api/agent/themes 自動觸發後端非同步生圖流程',
      '將每日主題與文章標題同步寫入「記事本」供回顧與整理',
    ],
    integrations: ['每日主題 API', '角色派發池', 'PixAI 非同步生圖', '記事本同步'],
    links: [
      { label: '查看記事本同步紀錄', to: '/notes' },
      { label: '前往提示詞庫', to: '/prompts' },
    ],
  },
]
