export type UserRole = 'USER' | 'ADMIN'

export type AuthUser = {
  id: string
  name: string
  email: string
  initials: string
  label: string
  role: UserRole
}
