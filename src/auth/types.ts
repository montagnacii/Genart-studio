export type UserRole = 'USER' | 'ADMIN'

export type ExternalLink = {
  label: string
  url: string
}

export type AuthUser = {
  id: string
  name: string
  email: string
  avatarUrl: string | null
  bio: string
  externalLinks: ExternalLink[]
  initials: string
  label: string
  role: UserRole
}
