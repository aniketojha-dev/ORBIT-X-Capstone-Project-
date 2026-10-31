import { createContext, useContext, useState } from 'react'
import { api, getToken, setToken, clearToken } from '../api/client'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('orbitx_user')
    if (!raw) return null
    try {
      return JSON.parse(raw)
    } catch {
      // Corrupt/older stored user object should never crash the whole app on
      // boot; treat it as signed out and let the login flow repopulate it.
      localStorage.removeItem('orbitx_user')
      return null
    }
  })
  const [loading, setLoading] = useState(false)

  async function register(email, name, password) {
    const res = await api.post('/auth/register', { email, name, password })
    setToken(res.access_token)
    localStorage.setItem('orbitx_user', JSON.stringify(res.user))
    setUser(res.user)
    return res.user
  }

  async function login(email, password) {
    const res = await api.post('/auth/login', { email, password })
    setToken(res.access_token)
    localStorage.setItem('orbitx_user', JSON.stringify(res.user))
    setUser(res.user)
    return res.user
  }

  function logout() {
    clearToken()
    localStorage.removeItem('orbitx_user')
    setUser(null)
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        getToken,
        register,
        login,
        logout,
        loading,
        setLoading,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
