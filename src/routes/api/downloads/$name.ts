import { createFileRoute } from '@tanstack/react-router'
import { GetObjectCommand, NoSuchKey } from '@aws-sdk/client-s3'
import { auth } from '#/lib/auth'
import {
  DOWNLOADS_PREFIX,
  contentDisposition,
  isDownloadName,
} from '#/lib/downloads'
import { getR2Client } from '#/server/r2-client'

const ALLOWED_ROLES = ['admin', 'staff', 'auditor']

// Sends one file from downloads/ after checking the role, so the page never
// links to the bucket's public address.
export const Route = createFileRoute('/api/downloads/$name')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const session = await auth.api.getSession({ headers: request.headers })
        if (!session) return new Response('Please sign in.', { status: 401 })
        const role = (session.user as { role?: string }).role ?? 'student'
        if (!ALLOWED_ROLES.includes(role)) {
          return new Response('Not allowed.', { status: 403 })
        }

        const { name } = params
        if (!isDownloadName(name)) {
          return new Response('File not found.', { status: 404 })
        }

        try {
          const file = await getR2Client().send(
            new GetObjectCommand({
              Bucket: process.env.R2_BUCKET_NAME!,
              Key: `${DOWNLOADS_PREFIX}${name}`,
            }),
          )
          const bytes = await file.Body!.transformToByteArray()
          const save = new URL(request.url).searchParams.has('save')
          return new Response(new Uint8Array(bytes), {
            headers: {
              'Content-Type': file.ContentType ?? 'application/octet-stream',
              'Content-Disposition': contentDisposition(name, save),
              'Cache-Control': 'private, no-store',
              'X-Content-Type-Options': 'nosniff',
            },
          })
        } catch (error) {
          if (error instanceof NoSuchKey) {
            return new Response('File not found.', { status: 404 })
          }
          throw error
        }
      },
    },
  },
})
