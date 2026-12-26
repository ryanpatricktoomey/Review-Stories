# Reps early enrollment and lesson notifications

## Teacher workflow

- Save the next month's code as usual. Enter the optional **First lesson date** (for January 2027: 2027-01-04). If already saved, select January and enter the same code again to add the date. A blank date leaves an existing date unchanged; otherwise the first published lesson is used as fallback.
- Students open Lesson Files after profile setup. The upcoming month appears separately from the current one; successful registration is saved to the existing member path. The current month gate and revocation controls are unchanged.
- Students may opt into lesson-only notifications on the welcome card; this preserves other opt-ins on the same registered device. They can manage their preferences on Notifications.
- Upload all three PDFs as usual. The published pack document is the final readiness signal; replacing PDFs under the same pack ID does not send another alert.
- **Existing release boundary preserved:** because the current lesson screen only exposes the current Seoul calendar month, a pack published before that month starts is staged. Its alert is sent on the first day (within ten minutes of the scheduled check), not on its upload date. This does not make next month's PDFs available earlier. No changes to Firestore/Storage rules are included because live rules are not in this repository.
- Notifications link directly to the pack in Lesson Files, are filtered by active monthly membership and lesson opt-in, and retain the existing event lock. As with the existing push implementation, an interrupted send after creating its lock requires manual investigation, not a blind resend.

## Deployment (backend first; do not deploy the proposed Firestore rules)

From a clean checkout of the reviewed branch, authenticated to the existing Firebase project:

```sh
cd functions
npm install
npm run lint
npm test
cd ..
firebase deploy --only functions:repsUpcomingEnrollment,functions:registerRepsPush,functions:repsLessonPublished,functions:repsLessonMonthOpened --project review-stories-f251f
```

Then merge to main to publish the frontend. Do not deploy Firestore or Storage rules from this repository. Before rollout, inspect the **live** rules to confirm that early-created member documents are readable at the start of their month, and test with a non-teacher account.

## Live smoke tests (not performed by local unit tests)

1. Current member can still open/download files. Revoked member cannot activate again.
2. New student with complete profile sees upcoming enrollment, enters next month's code, and sees the first date. Incorrect code does not grant access; five wrong attempts trigger a 15-minute cooldown. December access remains unchanged.
3. Reload and log in again; status persists. On Jan 1 (Seoul time) the current gate recognizes the membership.
4. Use a consenting test device to opt in. Confirm other preferences were retained. On iOS install as Home Screen app first.
5. In a test project, publish a complete pack; only the opt-in active members receive an alert, and its link scrolls to that pack. Future month's pack does not alert until the monthly boundary. Replacing the same pack or concurrent scheduled/event execution produces no duplicate event. Don't test production by sending a real class-wide pack.
