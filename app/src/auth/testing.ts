// Test helper shared by the auth and App tests (no test runner imports).
import type { AuthResult, AuthService, AuthUser } from './auth'

/** What tests usually give: id and name; the account is a name-only one that has nothing left to be offered. */
type UserInit = Pick<AuthUser, 'id' | 'displayName'> & Partial<AuthUser>

const complete = (user: UserInit): AuthUser => ({ account: 'name', nicknameOffered: true, ...user })

/** In-memory AuthService: tests choose what a sign-in returns and see what was asked. */
export class FakeAuth implements AuthService {
  user: AuthUser | null
  nameCalls: string[] = []
  googleCalls = 0
  signOutCalls = 0
  nameUpdates: string[] = []
  offerMarks = 0
  /** What the next sign-in returns; set a pending promise to test the "busy" state. */
  result: AuthResult | Promise<AuthResult> = { ok: true }
  /** What the next updateDisplayName returns. */
  updateResult: AuthResult | Promise<AuthResult> = { ok: true }
  private listeners = new Set<(user: AuthUser | null) => void>()

  constructor(user: UserInit | null = null) {
    this.user = user && complete(user)
  }

  subscribe = (listener: (user: AuthUser | null) => void): (() => void) => {
    this.listeners.add(listener)
    listener(this.user)
    return () => {
      this.listeners.delete(listener)
    }
  }

  signInWithName = async (name: string): Promise<AuthResult> => {
    this.nameCalls.push(name)
    const result = await this.result
    if (result.ok) this.setUser({ id: 'user-1', displayName: name })
    return result
  }

  signInWithGoogle = async (): Promise<AuthResult> => {
    this.googleCalls += 1
    return this.result
  }

  signOut = async (): Promise<void> => {
    this.signOutCalls += 1
    this.setUser(null)
  }

  updateDisplayName = async (name: string): Promise<AuthResult> => {
    this.nameUpdates.push(name)
    const result = await this.updateResult
    if (result.ok && this.user) this.setUser({ ...this.user, displayName: name })
    return result
  }

  markNicknameOffered = async (): Promise<void> => {
    this.offerMarks += 1
    if (this.user) this.setUser({ ...this.user, nicknameOffered: true })
  }

  setUser(user: UserInit | null) {
    this.user = user && complete(user)
    this.listeners.forEach((listener) => listener(this.user))
  }
}
