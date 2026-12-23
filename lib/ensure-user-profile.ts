import { doc, getDoc, setDoc } from "firebase/firestore";
import type { User } from "firebase/auth";
import { getFirebaseDb } from "./firebase-client";
import { defaultInterestScores } from "./interests";
import { generateReferralCode } from "./id";
import { generateUniqueNickname } from "./nickname";
import type { UserProfile } from "./types";

// Chiamata dopo login/registrazione: crea il documento users/{uid} se è la
// prima volta che l'utente si autentica (es. primo accesso con Google).
export async function ensureUserProfile(user: User): Promise<UserProfile> {
  const ref = doc(getFirebaseDb(), "users", user.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    return snap.data() as UserProfile;
  }

  const displayName = user.displayName ?? user.email?.split("@")[0] ?? "Viaggiatore";
  const nickname = await generateUniqueNickname(displayName);

  const profile: UserProfile = {
    uid: user.uid,
    displayName,
    nickname,
    nicknameLower: nickname.toLowerCase(),
    // L'email NON va salvata qui: i profili sono leggibili da chiunque.
    photoURL: user.photoURL,
    bio: "",
    interests: defaultInterestScores(),
    onboardingCompleted: false,
    createdAt: Date.now(),
    stats: { tripsCount: 0, totalDistanceKm: 0, followersCount: 0, followingCount: 0 },
    homeLocation: null,
    dreamDestinations: [],
    dreamDestinationKeys: [],
    referralCode: generateReferralCode(),
    participantTripIds: [],
  };
  await setDoc(ref, profile);
  return profile;
}
