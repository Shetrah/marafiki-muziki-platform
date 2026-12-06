import { readFile } from 'node:fs/promises';
import { cert, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
const uids = process.argv.slice(2).filter(Boolean);
if (!serviceAccountPath || !uids.length) {
  throw new Error('Set FIREBASE_SERVICE_ACCOUNT_PATH and pass one or more Firebase user UIDs.');
}

const serviceAccount = JSON.parse(await readFile(serviceAccountPath, 'utf8'));
const app = initializeApp({ credential: cert(serviceAccount) }, 'firebase-claims');
const auth = getAuth(app);

for (const uid of uids) {
  const user = await auth.getUser(uid);
  await auth.setCustomUserClaims(uid, { ...user.customClaims, role: 'authenticated' });
  console.log(`Supabase access claim set for Firebase user ${uid}. Ask the user to sign out and back in.`);
}
