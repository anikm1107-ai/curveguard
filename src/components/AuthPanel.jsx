import { useState } from 'react'
import { supabase } from '../lib/supabase'

export default function AuthPanel({ onClose }) {
  const [mode, setMode] = useState('signin') // 'signin' | 'signup'
  const [step, setStep] = useState('credentials') // 'credentials' | 'otp' | 'done'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [fullName, setFullName] = useState('')
  const [otp, setOtp] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState('')

  function resetFlow(nextMode) {
    setMode(nextMode)
    setStep('credentials')
    setPassword('')
    setOtp('')
    setError('')
    setInfo('')
  }

  async function handleCredentials(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)

    if (mode === 'signup') {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { full_name: fullName } },
      })
      setBusy(false)

      if (error) {
        if (/already registered|already exists/i.test(error.message)) {
          return setError('This email is already registered. Try signing in instead.')
        }
        return setError(error.message)
      }

      // Confirm email OFF → user is signed in immediately
      if (data.session) {
        setStep('done')
        setTimeout(() => onClose?.(), 600)
        return
      }

      // Confirm email ON → go to OTP step
      setInfo('We sent a 6-digit verification code to your email.')
      setStep('otp')
      return
    }

    // Sign in with password
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    })
    setBusy(false)

    if (error) {
      if (/invalid login credentials/i.test(error.message)) {
        return setError('Incorrect email or password.')
      }
      if (/email not confirmed/i.test(error.message)) {
        return setError(
          'Your email is not verified yet. Check your inbox for the 6-digit code.'
        )
      }
      return setError(error.message)
    }

    setStep('done')
    setTimeout(() => onClose?.(), 600)
  }

  async function sendOtp(e) {
    e.preventDefault()
    setError('')
    setInfo('')
    setBusy(true)

    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: false },
    })
    setBusy(false)

    if (error) {
      if (/not found|no user|invalid/i.test(error.message)) {
        return setError('No account found for this email. Please sign up first.')
      }
      return setError(error.message)
    }

    setInfo('Code sent. Enter the 6-digit OTP below.')
    setStep('otp')
  }

  async function verifyOtp(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    const { error } = await supabase.auth.verifyOtp({
      email,
      token: otp,
      type: 'email',
    })
    setBusy(false)
    if (error) return setError(error.message)
    setStep('done')
    setTimeout(() => onClose?.(), 600)
  }

  if (step === 'done') {
    return (
      <div className="max-w-sm mx-auto p-6 bg-slate-900/60 rounded-xl border border-slate-700 text-center">
        <h2 className="text-xl font-semibold text-emerald-400">Verified ✓</h2>
        <p className="text-sm text-slate-400 mt-2">You are signed in.</p>
      </div>
    )
  }

  return (
    <div className="max-w-sm mx-auto p-6 bg-slate-900/60 rounded-xl border border-slate-700 relative">
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 text-slate-400 hover:text-white text-lg leading-none"
          aria-label="Close"
        >
          ✕
        </button>
      )}

      {step === 'credentials' && (
        <div className="flex mb-5 rounded-lg bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => resetFlow('signin')}
            className={`flex-1 py-1.5 rounded-md text-sm font-medium transition ${
              mode === 'signin'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => resetFlow('signup')}
            className={`flex-1 py-1.5 rounded-md text-sm font-medium transition ${
              mode === 'signup'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Sign Up
          </button>
        </div>
      )}

      <h1 className="text-lg font-semibold text-white mb-1">
        {step === 'otp'
          ? 'Check your email'
          : mode === 'signin'
          ? 'Welcome back'
          : 'Create your account'}
      </h1>
      <p className="text-xs text-slate-400 mb-4">
        {step === 'otp'
          ? `Enter the 6-digit code sent to ${email}`
          : mode === 'signin'
          ? 'Sign in with your email and password.'
          : 'Create an account with your email and password.'}
      </p>

      {info && step !== 'otp' && (
        <p className="mb-3 text-xs text-emerald-400 bg-emerald-500/10 p-2 rounded">
          {info}
        </p>
      )}

      {step === 'credentials' && (
        <form onSubmit={handleCredentials} className="space-y-3">
          {mode === 'signup' && (
            <input
              type="text"
              placeholder="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-slate-800 text-white text-sm border border-slate-700"
            />
          )}
          <input
            type="email"
            required
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-800 text-white text-sm border border-slate-700"
          />
          <input
            type="password"
            required
            minLength={6}
            placeholder="Password (min 6 characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-3 py-2 rounded-lg bg-slate-800 text-white text-sm border border-slate-700"
          />
          <button
            disabled={busy}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy
              ? 'Please wait…'
              : mode === 'signin'
              ? 'Sign In'
              : 'Create Account'}
          </button>

          {mode === 'signin' && (
            <button
              type="button"
              onClick={sendOtp}
              disabled={busy || !email}
              className="w-full text-xs text-slate-400 hover:text-slate-200 disabled:opacity-40"
            >
              Or sign in with a 6-digit email code instead
            </button>
          )}
        </form>
      )}

      {step === 'otp' && (
        <form onSubmit={verifyOtp} className="space-y-3">
          {info && (
            <p className="text-xs text-emerald-400 bg-emerald-500/10 p-2 rounded">
              {info}
            </p>
          )}
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            required
            placeholder="123456"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
            className="w-full px-3 py-2 rounded-lg bg-slate-800 text-white text-center tracking-[0.5em] text-lg border border-slate-700"
          />
          <button
            disabled={busy}
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-medium disabled:opacity-50"
          >
            {busy ? 'Verifying…' : 'Verify OTP'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStep('credentials')
              setOtp('')
              setError('')
              setInfo('')
            }}
            className="w-full text-xs text-slate-400 hover:text-slate-200"
          >
            Back
          </button>
        </form>
      )}

      {error && (
        <p className="mt-3 text-xs text-rose-400 bg-rose-500/10 p-2 rounded">
          {error}
        </p>
      )}
    </div>
  )
}