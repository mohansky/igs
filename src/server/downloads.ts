import { createServerFn } from '@tanstack/react-start'
import { ListObjectsV2Command } from '@aws-sdk/client-s3'
import { DOWNLOADS_PREFIX, isDownloadName } from '#/lib/downloads'
import { requireRole } from './auth-utils'
import { getR2Client } from './r2-client'

export interface DownloadFile {
  name: string
  size: number
  lastModified: number
}

// Lists downloads/ live, so a file added to the bucket shows up without a
// deploy. Subfolders are ignored.
export const listDownloads = createServerFn({ method: 'GET' }).handler(
  async (): Promise<DownloadFile[]> => {
    await requireRole(['admin', 'staff'])
    const result = await getR2Client().send(
      new ListObjectsV2Command({
        Bucket: process.env.R2_BUCKET_NAME!,
        Prefix: DOWNLOADS_PREFIX,
        Delimiter: '/',
      }),
    )
    return (result.Contents ?? [])
      .map((obj) => ({
        name: (obj.Key ?? '').slice(DOWNLOADS_PREFIX.length),
        size: obj.Size ?? 0,
        lastModified: obj.LastModified?.getTime() ?? 0,
      }))
      .filter((file) => isDownloadName(file.name))
      .sort((a, b) => a.name.localeCompare(b.name))
  },
)
