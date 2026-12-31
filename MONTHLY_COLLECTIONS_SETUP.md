# Monthly Collections — daytime and evening Reps

This change adds the student collection library and teacher upload screen to both apps. The existing month-code enrollment remains authoritative; an active member can revisit that month even after the calendar changes. A revoked or non-member cannot retrieve the collection. Day and evening use their existing separate databases and buckets. The collection page displays only enrolled months, with a single 수강 코드 등록 field for students who have not yet entered an original monthly code. A valid unique code registers the matching month using the same member document as Lesson Files; no month selector, no locked unregistered month cards, and no additional review code. Duplicate codes are rejected rather than unlocking multiple months; failures are throttled and revoked memberships cannot be reactivated. Use unique monthly codes per track.

## Deploy (before merging the frontend)

Use your existing authenticated Firebase CLI, the checked-out feature branch, and the existing project configs. Install backend dependencies if necessary using each functions directory's existing package lock. From the repository root:

```sh
firebase deploy --only functions:default:repsMonthlyCollections --project review-stories-f251f
cd evening-backend
firebase deploy --only functions:evening:eveningRepsMonthlyCollections --project review-stories-f251f
```

The second selector targets the existing evening codebase. Check the CLI output for both function names in asia-northeast3. Do not deploy all functions or overwrite existing rules. Verify the daytime runtime service account can create/read objects in the daytime bucket, and the existing evening runtime account can create/read objects in the evening bucket. Confirm that neither bucket grants anonymous read access, Firebase Storage rules deny client access to monthly-collections/**, and Firestore rules deny client writes to monthlyCollectionIndex/**. The downloaded JSON is returned only by an authenticated callable after the membership check; no public download token or signed URL is issued. Do not put any collection HTML or content into the public GitHub repository.

Once both functions are verified, merge the frontend branch and wait for GitHub Pages deployment. On both apps, open Monthly Collections from the home page; use a teacher account to open Manage Monthly Collections in the existing teacher dashboard. Choose the correct month (must already exist) and select the completed Reps monthly HTML file. The file title must include the English month and four-digit year, e.g. December 2026. The reader shell extracts the existing JSON payload, never executes uploaded scripts, and retains the existing review layout. Select Publish collection. Re-upload to replace it or use Unpublish to hide it. Future months remain Coming soon until the teacher publishes.

## Verification before announcing
- Teacher: publish December in daytime only; verify all 20 lessons, full lessons, expression bank, saved expressions and practice on desktop and phone.
- Day member with December code previously activated: open December with no new code; verify access after January begins.
- Day non-member, revoked member, signed-out visitor and evening-only member: no daytime December content or locked December card. Enter a valid historical code on the collection page and verify that only its matching month appears; verify wrong, duplicate, revoked and other-track codes cannot unlock anything.
- Evening teacher: publish a separate evening collection when ready. Verify that a daytime-only member cannot retrieve it.
- Verify sign-in survives navigation and local saved progress is separated by account, track, and month; it stays on that browser and is not cloud-synced.
- Check storage object direct URL anonymously: access denied.
- Future month stays pending. Test replacement and unpublish.

No existing monthly content is included in this code. The December HTML file remains the teacher's private source; upload it only via the management screen. No automatic notifications are added.
