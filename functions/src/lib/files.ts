import { getStorage } from 'firebase-admin/storage';
import { HttpsError } from 'firebase-functions/v2/https';
import { PAPER_MAX_BYTES, sniffType } from '../rules/papers';

/** Checks a file that the app just uploaded: it must really be a PDF or a photo. Otherwise it is deleted. Returns the type. */
export async function checkUpload(path: string): Promise<string> {
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) throw new HttpsError('not-found', 'The upload did not arrive. Try again.');
  const [[meta], [start]] = await Promise.all([file.getMetadata(), file.download({ start: 0, end: 15 })]);
  const type = sniffType(start);
  if (!type || Number(meta.size) > PAPER_MAX_BYTES) {
    await file.delete({ ignoreNotFound: true });
    throw new HttpsError('invalid-argument', 'Only a PDF, JPG or PNG up to 10 MB can be uploaded.');
  }
  return type;
}

export async function readFile(path: string): Promise<string> {
  const [bytes] = await getStorage().bucket().file(path).download();
  return bytes.toString('base64');
}
export const deleteFile = (path: string) => getStorage().bucket().file(path).delete({ ignoreNotFound: true });
