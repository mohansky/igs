import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { format, parseISO } from 'date-fns'
import { createEnquiry, updateEnquiry } from '#/server/enquiries'
import type { Enquiry } from '#/server/enquiries'
import {
  ENQUIRY_CLASSES,
  ENQUIRY_SOURCES,
  enquiryTitle,
  phoneKey,
} from '#/lib/enquiries'
import { schoolToday } from '#/lib/fee-math'
import { academicYearLabel, currentFyStartYear } from '#/lib/financial-year'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Textarea } from '#/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { toast } from 'sonner'

// This academic year and the next two.
const joiningYears = () =>
  [0, 1, 2].map((n) => academicYearLabel(currentFyStartYear() + n))

type EnquiryForm = ReturnType<typeof toForm>

const toForm = (enquiry?: Enquiry) => ({
  childName: enquiry?.childName ?? '',
  childDob: enquiry?.childDob ?? '',
  classSought: enquiry?.classSought ?? '',
  joiningYear: enquiry?.joiningYear ?? '',
  parentName: enquiry?.parentName ?? '',
  parentOccupation: enquiry?.parentOccupation ?? '',
  parentPhone: enquiry?.parentPhone ?? '',
  parentEmail: enquiry?.parentEmail ?? '',
  address: enquiry?.address ?? '',
  enquiryDate: enquiry?.enquiryDate ?? schoolToday(),
  source: enquiry?.source ?? '',
  followUpDate: enquiry?.followUpDate ?? '',
  notes: enquiry?.notes ?? '',
})

export function formatDate(d: string | null | undefined) {
  if (!d) return '—'
  try {
    return format(parseISO(d), 'dd MMM yyyy')
  } catch {
    return d
  }
}

// ── New / Edit Enquiry Dialog ─────────────────────────────────

export function OptionSelect({
  id,
  value,
  options,
  placeholder,
  disabled,
  onChange,
}: {
  id: string
  value: string
  options: string[]
  placeholder: string
  disabled?: boolean
  onChange: (value: string) => void
}) {
  // Keep showing a saved value that's no longer one of the options.
  const all = value && !options.includes(value) ? [value, ...options] : options
  return (
    <Select
      value={value || NONE}
      disabled={disabled}
      onValueChange={(v) => onChange(v === NONE ? '' : v)}
    >
      <SelectTrigger id={id} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{placeholder}</SelectItem>
        {all.map((o) => (
          <SelectItem key={o} value={o}>
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

// Radix Select doesn't allow an empty item value.
const NONE = '__none__'

// Adds an enquiry (optionally pre-filled with `initial`), or edits the one
// passed in.
export function EnquiryFormDialog({
  enquiry,
  initial,
  trigger,
  enquiries,
  onSaved,
}: {
  enquiry?: Enquiry
  initial?: Partial<EnquiryForm>
  trigger?: React.ReactNode
  enquiries: Enquiry[]
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState<EnquiryForm>(() => ({
    ...toForm(enquiry),
    ...initial,
  }))
  const set = (k: keyof typeof form, v: string) =>
    setForm((p) => ({ ...p, [k]: v }))

  const mutation = useMutation({
    mutationFn: async () => {
      const { notes, ...rest } = form
      const fields = {
        childName: rest.childName.trim(),
        childDob: rest.childDob || null,
        classSought: rest.classSought || null,
        joiningYear: rest.joiningYear || null,
        parentName: rest.parentName.trim(),
        parentOccupation: rest.parentOccupation || null,
        parentPhone: rest.parentPhone.trim(),
        parentEmail: rest.parentEmail.trim() || null,
        address: rest.address || null,
        enquiryDate: rest.enquiryDate,
        source: rest.source || null,
        followUpDate: rest.followUpDate || null,
      }
      if (!enquiry) {
        await createEnquiry({ data: { ...fields, notes: notes || null } })
        return
      }
      // Send notes only if edited here, so saving other details can't undo an
      // update someone else logged in the meantime.
      const notesEdited = notes !== (enquiry.notes ?? '')
      await updateEnquiry({
        data: {
          id: enquiry.id,
          updates: notesEdited ? { ...fields, notes: notes || null } : fields,
        },
      })
    },
    onSuccess: () => {
      toast.success(enquiry ? 'Enquiry updated' : 'Enquiry added')
      setOpen(false)
      onSaved()
    },
    onError: () => toast.error('Failed to save enquiry'),
  })

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (
      !form.parentName.trim() ||
      !form.parentPhone.trim() ||
      !form.enquiryDate
    ) {
      toast.error('Parent name, phone and enquiry date are required')
      return
    }
    mutation.mutate()
  }

  const key = phoneKey(form.parentPhone)
  const samePhone = key
    ? enquiries.filter(
        (e) => e.id !== enquiry?.id && phoneKey(e.parentPhone) === key,
      )
    : []

  const id = (name: string) => `enquiry-${enquiry?.id ?? 'new'}-${name}`

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Start from the saved enquiry each time an edit is opened. A new
        // enquiry keeps what was typed if the dialog is closed by accident.
        if (next && (enquiry || mutation.isSuccess)) {
          setForm({ ...toForm(enquiry), ...initial })
          mutation.reset()
        }
        setOpen(next)
      }}
    >
      <DialogTrigger asChild>
        {trigger ? (
          trigger
        ) : enquiry ? (
          <Button size="sm" variant="outline">
            Edit details
          </Button>
        ) : (
          <Button size="sm">+ New Enquiry</Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{enquiry ? 'Edit Enquiry' : 'New Enquiry'}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={id('parent')}>Parent Name *</Label>
              <Input
                id={id('parent')}
                required
                maxLength={200}
                value={form.parentName}
                onChange={(e) => set('parentName', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('phone')}>Phone *</Label>
              <Input
                id={id('phone')}
                type="tel"
                required
                maxLength={30}
                value={form.parentPhone}
                onChange={(e) => set('parentPhone', e.target.value)}
              />
              {form.parentPhone.trim() && !key && (
                <p className="text-xs text-muted-foreground">
                  Fewer than 10 digits. Please check the number.
                </p>
              )}
              {samePhone.length > 0 && (
                <p className="text-xs text-destructive">
                  Already on another enquiry:{' '}
                  {samePhone
                    .map(
                      (e) =>
                        `${enquiryTitle(e)} (${formatDate(e.enquiryDate)})`,
                    )
                    .join(', ')}
                </p>
              )}
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('child')}>Child Name</Label>
              <Input
                id={id('child')}
                maxLength={200}
                value={form.childName}
                onChange={(e) => set('childName', e.target.value)}
                placeholder="Leave blank if not known yet"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('dob')}>Child&apos;s Date of Birth</Label>
              <Input
                id={id('dob')}
                type="date"
                value={form.childDob}
                onChange={(e) => set('childDob', e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('class')}>Class</Label>
              <OptionSelect
                id={id('class')}
                value={form.classSought}
                options={ENQUIRY_CLASSES}
                placeholder="Not sure yet"
                onChange={(v) => set('classSought', v)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('year')}>Joining Year</Label>
              <OptionSelect
                id={id('year')}
                value={form.joiningYear}
                options={joiningYears()}
                placeholder="Not sure yet"
                onChange={(v) => set('joiningYear', v)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('source')}>How did they hear about us?</Label>
              <OptionSelect
                id={id('source')}
                value={form.source}
                options={ENQUIRY_SOURCES}
                placeholder="Not known"
                onChange={(v) => set('source', v)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id('follow-up')}>Follow Up On</Label>
              <Input
                id={id('follow-up')}
                type="date"
                value={form.followUpDate}
                onChange={(e) => set('followUpDate', e.target.value)}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor={id('notes')}>Notes</Label>
              <Textarea
                id={id('notes')}
                rows={3}
                maxLength={10000}
                value={form.notes}
                onChange={(e) => set('notes', e.target.value)}
              />
            </div>
          </div>

          <details className="rounded-lg border p-3" open={!!enquiry}>
            <summary className="cursor-pointer text-sm font-medium">
              More details
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={id('date')}>Enquiry Date *</Label>
                <Input
                  id={id('date')}
                  type="date"
                  value={form.enquiryDate}
                  onChange={(e) => set('enquiryDate', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={id('email')}>Email</Label>
                <Input
                  id={id('email')}
                  type="email"
                  value={form.parentEmail}
                  onChange={(e) => set('parentEmail', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={id('occupation')}>Parent Occupation</Label>
                <Input
                  id={id('occupation')}
                  maxLength={200}
                  value={form.parentOccupation}
                  onChange={(e) => set('parentOccupation', e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={id('address')}>Address</Label>
                <Input
                  id={id('address')}
                  maxLength={1000}
                  value={form.address}
                  onChange={(e) => set('address', e.target.value)}
                />
              </div>
            </div>
          </details>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Saving…' : 'Save Enquiry'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
