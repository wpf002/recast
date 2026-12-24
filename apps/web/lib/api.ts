import type { ApiError, CapabilitiesDto, FormatId, JobDto, JobOptions } from '@recast/formats';

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(
  /\/$/,
  '',
);

const OFFLINE = 'Can’t reach the converter. Check your connection and try again.';

async function readError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as Partial<ApiError>;
    if (typeof body.message === 'string') return body.message;
  } catch {
    // fall through
  }
  return 'Something went wrong. Try again.';
}

export async function fetchCapabilities(signal?: AbortSignal): Promise<CapabilitiesDto> {
  const res = await fetch(`${API_URL}/v1/capabilities`, { signal });
  if (!res.ok) throw new Error(await readError(res));
  return (await res.json()) as CapabilitiesDto;
}

export async function fetchJobs(ids: string[], signal?: AbortSignal): Promise<JobDto[]> {
  const res = await fetch(`${API_URL}/v1/jobs?ids=${ids.map(encodeURIComponent).join(',')}`, {
    signal,
  });
  if (!res.ok) throw new Error(await readError(res));
  return ((await res.json()) as { jobs: JobDto[] }).jobs;
}

export async function deleteJob(id: string): Promise<void> {
  const res = await fetch(`${API_URL}/v1/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(await readError(res));
}

export function downloadUrl(id: string): string {
  return `${API_URL}/v1/jobs/${encodeURIComponent(id)}/download`;
}

export interface Upload {
  promise: Promise<JobDto>;
  abort: () => void;
}

/** Upload with progress. XHR, because fetch still has no upload progress events. */
export function uploadJob(
  file: File,
  to: FormatId,
  options: JobOptions,
  onProgress: (fraction: number) => void,
): Upload {
  const xhr = new XMLHttpRequest();
  const promise = new Promise<JobDto>((resolve, reject) => {
    const form = new FormData();
    // Fields first: the API refuses the request before reading the file if these are wrong.
    form.append('to', to);
    form.append('options', JSON.stringify(options));
    form.append('file', file, file.name);

    xhr.open('POST', `${API_URL}/v1/jobs`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      const body = xhr.response as (JobDto & Partial<ApiError>) | null;
      if (xhr.status === 201 && body) resolve(body);
      else reject(new Error(body?.message ?? 'Something went wrong. Try again.'));
    };
    xhr.onerror = () => reject(new Error(OFFLINE));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    xhr.send(form);
  });
  return { promise, abort: () => xhr.abort() };
}
