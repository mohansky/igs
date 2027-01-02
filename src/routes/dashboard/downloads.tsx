import { createFileRoute } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { Download04Icon, File01Icon } from 'hugeicons-react'
import { Button } from '#/components/ui/button'
import { Skeleton } from '#/components/ui/skeleton'
import {
  downloadHref,
  downloadTitle,
  fileExtension,
  formatFileSize,
  isViewable,
} from '#/lib/downloads'
import { requireRouteRole } from '#/lib/route-guards'
import { formatDate } from '#/lib/utils'
import { listDownloads } from '#/server/downloads'

export const Route = createFileRoute('/dashboard/downloads')({
  beforeLoad: ({ context }) => {
    requireRouteRole(context, ['admin', 'staff'])
  },
  component: DownloadsPage,
})

function DownloadsPage() {
  const {
    data: files = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['downloads'],
    queryFn: () => listDownloads(),
  })

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Downloads</h1>
        <p className="text-sm text-muted-foreground">
          Forms and documents for school staff.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      ) : isError ? (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <p>The files could not be loaded.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : files.length === 0 ? (
        <p className="text-sm text-muted-foreground">No files yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {files.map((file) => {
            const title = downloadTitle(file.name)
            return (
              <li
                key={file.name}
                className="flex flex-wrap items-center gap-3 p-4"
              >
                <File01Icon className="size-6 shrink-0 text-muted-foreground" />
                <div className="min-w-40 flex-1">
                  <p className="font-medium wrap-break-word">{title}</p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      fileExtension(file.name).toUpperCase(),
                      formatFileSize(file.size),
                      `Updated ${formatDate(new Date(file.lastModified).toISOString())}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
                {/* The site-wide link colour beats button colours, hence the "!" */}
                <div className="flex gap-2">
                  {isViewable(file.name) && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-foreground! hover:text-accent-foreground!"
                      asChild
                    >
                      <a
                        href={downloadHref(file.name)}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${title}`}
                      >
                        Open
                      </a>
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="text-primary-foreground!"
                    asChild
                  >
                    <a
                      href={downloadHref(file.name, { save: true })}
                      download
                      aria-label={`Download ${title}`}
                    >
                      <Download04Icon className="size-4" />
                      Download
                    </a>
                  </Button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
