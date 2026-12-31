import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ToastProvider } from '../ui/Toast'
import { ApiError } from '../../api/client'

const auth = { changePassword: vi.fn(), logoutAll: vi.fn(), deleteAccount: vi.fn() }
vi.mock('../../context/AuthContext', () => ({ useAuth: () => auth }))
const { default: SecurityCard } = await import('./SecurityCard')

function renderCard() {
  return render(
    <MemoryRouter initialEntries={['/account']}>
      <ToastProvider>
        <Routes>
          <Route path="/account" element={<SecurityCard />} />
          <Route path="/login" element={<div>login page</div>} />
        </Routes>
      </ToastProvider>
    </MemoryRouter>,
  )
}

// Labels end with a "*" for required fields, so match from the start.
const type = (label, value) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^${label}`)), { target: { value } })

describe('SecurityCard', () => {
  it('only enables Change password once the form is valid', async () => {
    auth.changePassword.mockResolvedValue({})
    renderCard()
    const button = screen.getByRole('button', { name: /change password/i })
    expect(button).toBeDisabled()

    type('Current password', 'old-pass-1')
    type('New password', 'new-pass-22')
    type('Repeat new password', 'new-pass-2')
    expect(screen.getByText("The passwords don't match.")).toBeInTheDocument()
    expect(button).toBeDisabled()

    type('Repeat new password', 'new-pass-22')
    expect(button).toBeEnabled()
    fireEvent.click(button)
    await waitFor(() => expect(auth.changePassword).toHaveBeenCalledWith('old-pass-1', 'new-pass-22'))
    expect(await screen.findByText('Password changed')).toBeInTheDocument()
  })

  it('shows the server message when the current password is wrong', async () => {
    auth.changePassword.mockRejectedValue(new ApiError(403, 'WRONG_PASSWORD', 'Your current password is not correct.'))
    renderCard()
    type('Current password', 'nope-1')
    type('New password', 'new-pass-22')
    type('Repeat new password', 'new-pass-22')
    fireEvent.click(screen.getByRole('button', { name: /change password/i }))
    expect(await screen.findByText('Your current password is not correct.')).toBeInTheDocument()
  })

  it('deletes the account only after the password is entered', async () => {
    auth.deleteAccount.mockResolvedValue()
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
    const confirm = screen.getAllByRole('button', { name: /delete account/i }).at(-1)
    expect(confirm).toBeDisabled()
    type('Enter your password to confirm', 'pw-123')
    fireEvent.click(confirm)
    await waitFor(() => expect(auth.deleteAccount).toHaveBeenCalledWith('pw-123'))
    expect(await screen.findByText('login page')).toBeInTheDocument()
  })

  it('keeps the dialog open with the reason when deletion is refused', async () => {
    auth.deleteAccount.mockRejectedValue(new ApiError(409, 'ANALYSIS_RUNNING', 'One of your analyses is still running.'))
    renderCard()
    fireEvent.click(screen.getByRole('button', { name: /delete account/i }))
    type('Enter your password to confirm', 'pw-123')
    fireEvent.click(screen.getAllByRole('button', { name: /delete account/i }).at(-1))
    expect(await screen.findByText('One of your analyses is still running.')).toBeInTheDocument()
    expect(screen.queryByText('login page')).not.toBeInTheDocument()
  })
})
