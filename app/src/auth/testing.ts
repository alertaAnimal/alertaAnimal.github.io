// Test helper shared by the auth and App tests (no test runner imports).
import type { AuthResult, AuthService, AuthUser } from './auth'

/** In-memory AuthService: tests choose what a sign-in returns and see what was asked. */
export class FakeAuth implements AuthService {
  user: AuthUser | null
  nameCalls: string[] = []
  googleCalls = 0
  signOutCalls = 0
  /** What the next sign-in returns; set a pending promise to test the "busy" state. */
  result: AuthResult | Promise<AuthResult> = { ok: true }
  private listeners = new Set<(user: AuthUser | null) => void>()

  constructor(user: AuthUser | null = null) {
    this.user = user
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

  setUser(user: AuthUser | null) {
    this.user = user
    this.listeners.forEach((listener) => listener(user))
  }
}
