import { createFileRoute } from '@tanstack/react-router'
import { requireRouteRole } from '#/lib/route-guards'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import {
  listEnquiries,
  updateEnquiry,
  logEnquiryUpdate,
  deleteEnquiry,
} from '#/server/enquiries'
import type { Enquiry } from '#/server/enquiries'
import {
  CLOSE_REASONS,
  ENQUIRY_STATUSES,
  enquiryTitle,
  isFollowUpDue,
  isOpenEnquiry,
  matchesEnquirySearch,
} from '#/lib/enquiries'
import type { EnquiryStatus } from '#/lib/enquiries'
import { schoolToday } from '#/lib/fee-math'
import {
  EnquiryFormDialog,
  OptionSelect,
  formatDate,
} from '#/components/dashboard/EnquiryFormDialog'
import { Card, CardContent, CardDescription } from '#/components/ui/card'
import { Button } from '#/components/ui/button'
import { Input } from '#/components/ui/input'
import { Label } from '#/components/ui/label'
import { Skeleton } from '#/components/ui/skeleton'
import { cn } from '#/lib/utils'
import { toast } from 'sonner'

export const Route = createFileRoute('/dashboard/enquiries')({
  beforeLoad: ({ context }) => {
    requireRouteRole(context, ['admin', 'staff'])
  },
  component: EnquiriesPage,
})

const STATUS_COLORS: Record<EnquiryStatus, string> = {
  new: 'bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300',
  'visit-scheduled':
    'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300',
  visited:
    'bg-purple-100 text-purple-800 dark:bg-purple-900/30 dark:text-purple-300',
  applied:
    'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300',
  admitted:
    'bg-emerald-600 text-white dark:bg-emerald-700 dark:text-emerald-50',
  closed: 'bg-gray-100 text-gray-600 dark:bg-gray-800/30 dark:text-gray-400',
}

const STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: 'New',
  'visit-scheduled': 'Visit Scheduled',
  visited: 'Visited',
  applied: 'Applied',
  admitted: 'Admitted',
  closed: 'Closed',
}

// ── Log a call or message ─────────────────────────────────────

function LogUpdateForm({
  enquiry,
  onLogged,
}: {
  enquiry: Enquiry
  onLogged: () => void
}) {
  const [text, setText] = useState('')
  // null = not touched, so the saved date shows and stays as it is.
  const [date, setDate] = useState<string | null>(null)
  const followUpDate = date ?? enquiry.followUpDate ?? ''

  const mutation = useMutation({
    mutationFn: () =>
      logEnquiryUpdate({
        data: { id: enquiry.id, text, followUpDate: followUpDate || null },
      }),
    onSuccess: () => {
      toast.success('Update logged')
      setText('')
      setDate(null)
      onLogged()
    },
    onError: () => toast.error('Failed to log update'),
  })

  return (
    <form
      className="flex flex-wrap items-end gap-3 rounded-lg border p-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) mutation.mutate()
      }}
    >
      <div className="min-w-56 flex-1 space-y-1.5">
        <Label htmlFor={`log-${enquiry.id}`}>Log a call or message</Label>
        <Input
          id={`log-${enquiry.id}`}
          maxLength={500}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="e.g. Called, will visit next week"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`next-${enquiry.id}`}>Next follow-up</Label>
        <Input
          id={`next-${enquiry.id}`}
          type="date"
          value={followUpDate}
          onChange={(e) => setDate(e.target.value)}
        />
      </div>
      <Button type="submit" disabled={!text.trim() || mutation.isPending}>
        {mutation.isPending ? 'Saving…' : 'Log'}
      </Button>
    </form>
  )
}

// ── Expanded Enquiry Card ─────────────────────────────────────

function EnquiryDetail({
  enquiry,
  enquiries,
  userRole,
  onUpdate,
  onDelete,
}: {
  enquiry: Enquiry
  enquiries: Enquiry[]
  userRole: string
  onUpdate: () => void
  onDelete: () => void
}) {
  const readOnly = userRole === 'auditor'
  const [editVisitDate, setEditVisitDate] = useState(enquiry.visitDate ?? '')
  const [editVisitTime, setEditVisitTime] = useState(enquiry.visitTime ?? '')
  const [visitChanged, setVisitChanged] = useState(false)

  const updateMutation = useMutation({
    mutationFn: (
      updates: Parameters<typeof updateEnquiry>[0]['data']['updates'],
    ) => updateEnquiry({ data: { id: enquiry.id, updates } }),
    onSuccess: onUpdate,
    onError: () => toast.error('Update failed'),
  })

  const deleteMutation = useMutation({
    mutationFn: () => deleteEnquiry({ data: { id: enquiry.id } }),
    onSuccess: () => {
      toast.success('Enquiry deleted')
      onDelete()
    },
    onError: () => toast.error('Delete failed'),
  })

  return (
    <div
      className="mt-4 space-y-5 border-t pt-4 text-sm"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Details grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Detail label="Class" value={enquiry.classSought} />
        <Detail label="Joining Year" value={enquiry.joiningYear} />
        <Detail label="Child DOB" value={formatDate(enquiry.childDob)} />
        <Detail label="Parent Occupation" value={enquiry.parentOccupation} />
        <Detail label="Phone">
          <a
            href={`tel:${enquiry.parentPhone}`}
            className="text-primary underline"
          >
            {enquiry.parentPhone}
          </a>
        </Detail>
        {enquiry.parentEmail && (
          <Detail label="Email">
            <a
              href={`mailto:${enquiry.parentEmail}`}
              className="text-primary underline"
            >
              {enquiry.parentEmail}
            </a>
          </Detail>
        )}
        <Detail label="Address" value={enquiry.address} />
        <Detail label="Source" value={enquiry.source} />
        <Detail label="Enquiry Date" value={formatDate(enquiry.enquiryDate)} />
      </div>

      {!readOnly && (
        <EnquiryFormDialog
          enquiry={enquiry}
          enquiries={enquiries}
          onSaved={onUpdate}
        />
      )}

      {/* Visit appointment */}
      <div className="rounded-lg border p-3 space-y-3">
        <p className="font-medium">Campus Visit Appointment</p>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Date</Label>
            <Input
              type="date"
              className="h-8 text-sm"
              disabled={readOnly}
              value={editVisitDate}
              onChange={(e) => {
                setEditVisitDate(e.target.value)
                setVisitChanged(true)
              }}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">Time</Label>
            <Input
              type="time"
              className="h-8 text-sm"
              disabled={readOnly}
              value={editVisitTime}
              onChange={(e) => {
                setEditVisitTime(e.target.value)
                setVisitChanged(true)
              }}
            />
          </div>
          {visitChanged && (
            <Button
              size="sm"
              onClick={() => {
                updateMutation.mutate({
                  visitDate: editVisitDate || null,
                  visitTime: editVisitTime || null,
                  status: editVisitDate
                    ? 'visit-scheduled'
                    : (enquiry.status as EnquiryStatus),
                })
                setVisitChanged(false)
              }}
              disabled={updateMutation.isPending}
            >
              Save
            </Button>
          )}
        </div>
      </div>

      {/* Notes */}
      {!readOnly && <LogUpdateForm enquiry={enquiry} onLogged={onUpdate} />}
      <div>
        <span className="font-medium text-muted-foreground">Notes</span>
        <p className="mt-1 whitespace-pre-wrap rounded-lg bg-muted/50 p-3">
          {enquiry.notes || 'No notes yet'}
        </p>
      </div>

      {/* Status buttons */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {!readOnly &&
            ENQUIRY_STATUSES.map((s) => (
              <Button
                key={s}
                size="sm"
                variant={enquiry.status === s ? 'default' : 'outline'}
                disabled={enquiry.status === s || updateMutation.isPending}
                onClick={() => updateMutation.mutate({ status: s })}
              >
                {STATUS_LABELS[s]}
              </Button>
            ))}
        </div>
        {userRole === 'admin' && (
          <Button
            size="sm"
            variant="destructive"
            disabled={deleteMutation.isPending}
            onClick={() => {
              if (confirm(`Delete enquiry for ${enquiryTitle(enquiry)}?`)) {
                deleteMutation.mutate()
              }
            }}
          >
            Delete
          </Button>
        )}
      </div>

      {enquiry.status === 'closed' && (
        <div className="max-w-xs space-y-1.5">
          <Label htmlFor={`close-reason-${enquiry.id}`}>
            Why didn&apos;t they join?
          </Label>
          <OptionSelect
            id={`close-reason-${enquiry.id}`}
            value={enquiry.closeReason ?? ''}
            options={CLOSE_REASONS}
            placeholder="Select reason"
            disabled={readOnly || updateMutation.isPending}
            onChange={(v) => updateMutation.mutate({ closeReason: v || null })}
          />
        </div>
      )}
    </div>
  )
}

function Detail({
  label,
  value,
  children,
}: {
  label: string
  value?: string | null
  children?: React.ReactNode
}) {
  const content = children ?? (value || '—')
  return (
    <div>
      <span className="font-medium text-muted-foreground">{label}</span>
      <p className="mt-0.5">{content}</p>
    </div>
  )
}

// ── Page ─────────────────────────────────────────────────────

type Filter = EnquiryStatus | 'all' | 'due'

function EnquiriesPage() {
  const { session } = Route.useRouteContext()
  const userRole = (session.user as { role?: string }).role ?? 'staff'
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [expandedId, setExpandedId] = useState<number | null>(null)

  const { data: items = [], isLoading } = useQuery({
    queryKey: ['enquiries'],
    queryFn: () => listEnquiries(),
  })

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['enquiries'] })

  const today = schoolToday()
  const inFilter = (e: Enquiry, f: Filter) =>
    f === 'all' || (f === 'due' ? isFollowUpDue(e, today) : e.status === f)

  const filtered = items.filter(
    (e) => inFilter(e, filter) && matchesEnquirySearch(e, search),
  )
  if (filter === 'due') {
    filtered.sort((a, b) =>
      (a.followUpDate ?? '').localeCompare(b.followUpDate ?? ''),
    )
  }

  const filterLabel = (f: Filter) =>
    f === 'all' ? 'All' : f === 'due' ? 'Follow-up due' : STATUS_LABELS[f]

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Enquiries</h1>
          <p className="text-sm text-muted-foreground">
            Prospective families who have reached out
          </p>
        </div>
        {userRole !== 'auditor' && (
          <EnquiryFormDialog enquiries={items} onSaved={invalidate} />
        )}
      </div>

      <Input
        type="search"
        aria-label="Search enquiries"
        placeholder="Search by name, phone or email"
        className="max-w-sm"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {/* Filter tabs */}
      <div className="flex flex-wrap gap-2">
        {(['all', 'due', ...ENQUIRY_STATUSES] as const).map((s) => (
          <Button
            key={s}
            variant={filter === s ? 'default' : 'outline'}
            size="sm"
            onClick={() => setFilter(s)}
          >
            {filterLabel(s)}
            <span className="ml-1.5 rounded-full bg-background/20 px-1.5 text-xs">
              {items.filter((e) => inFilter(e, s)).length}
            </span>
          </Button>
        ))}
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-2">
                    <Skeleton className="h-5 w-40" />
                    <Skeleton className="h-4 w-56" />
                  </div>
                  <Skeleton className="h-3 w-24" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <CardDescription>No enquiries found</CardDescription>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {filtered.map((enq) => {
            const isExpanded = expandedId === enq.id
            const status = enq.status as EnquiryStatus
            return (
              <Card
                key={enq.id}
                className={cn(
                  'cursor-pointer transition-shadow hover:shadow-md p-0',
                  status === 'new' && 'border-l-4 border-l-chart-2',
                )}
                onClick={() => setExpandedId(isExpanded ? null : enq.id)}
              >
                <CardContent className="p-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold truncate">
                          {enquiryTitle(enq)}
                        </span>
                        <span
                          className={cn(
                            'inline-flex shrink-0 rounded-full px-2 py-0.5 text-xs font-medium',
                            STATUS_COLORS[status],
                          )}
                        >
                          {STATUS_LABELS[status]}
                        </span>
                        {(enq.classSought || enq.joiningYear) && (
                          <span className="text-xs text-muted-foreground">
                            {[enq.classSought, enq.joiningYear]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                        {enq.followUpDate && isOpenEnquiry(status) && (
                          <span
                            className={cn(
                              'text-xs',
                              isFollowUpDue(enq, today)
                                ? 'font-medium text-destructive'
                                : 'text-muted-foreground',
                            )}
                          >
                            Follow up: {formatDate(enq.followUpDate)}
                          </span>
                        )}
                        {status === 'closed' && enq.closeReason && (
                          <span className="text-xs text-muted-foreground">
                            {enq.closeReason}
                          </span>
                        )}
                        {enq.visitDate && (
                          <span className="text-xs text-muted-foreground">
                            Visit: {formatDate(enq.visitDate)}
                            {enq.visitTime ? ` · ${enq.visitTime}` : ''}
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {enq.parentName}
                        {enq.parentPhone ? ` · ${enq.parentPhone}` : ''}
                        {enq.source ? ` · ${enq.source}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {enq.enquiryDate ? formatDate(enq.enquiryDate) : '—'}
                    </span>
                  </div>

                  {isExpanded && (
                    <EnquiryDetail
                      enquiry={enq}
                      enquiries={items}
                      userRole={userRole}
                      onUpdate={() => {
                        invalidate()
                      }}
                      onDelete={() => {
                        setExpandedId(null)
                        invalidate()
                      }}
                    />
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}
    </div>
  )
}
