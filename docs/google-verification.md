# Getting Oasis past Google's "access blocked" screens

Prepared for Ty Christopher Black. Copy the answers below into Google's forms. Only the owner of the Oasis Google Cloud
project can submit them: nobody else, Claude included, can submit them for you.

## Why teachers are blocked

There are two different blocks, and both need fixing:

| What the teacher sees | Cause | Fix | Who |
|---|---|---|---|
| "Access blocked: Oasis has not completed the Google verification process" or "Google hasn't verified this app" | Oasis asks for Classroom scopes, which Google counts as **sensitive**. Until Google verifies the app, it's limited to test users and 100 users in total. | Part A: OAuth app verification | Cloud project owner |
| "Access blocked: your institution's admin needs to review Oasis" or "This app is blocked" (always for students under 18) | The school's Google Workspace blocks third-party apps it hasn't approved. | Part B: the district marks Oasis as Trusted | District IT, after you email them |

Part B unblocks one district right away, without waiting for Google. Part A unblocks every school, but takes Google
2 to 6 weeks. Start both today.

The code already asks for the least it can: sign-in asks only for `openid email profile`, and only teachers are asked for
Classroom scopes, later, when they connect Classroom (`supabase/functions/_shared/scopes.ts`).

## Part A: Google OAuth verification

### Before you submit (Google rejects the app without these)

- [ ] **Your own domain.** Google won't verify an app on a `*.vercel.app` address. Buy one (for example
      `oasislessons.org`), add it in Vercel, then verify it in [Google Search Console](https://search.google.com/search-console)
      **with the same Google account that owns the Cloud project**.
- [ ] In Cloud Console → APIs & Services → **OAuth consent screen** (Branding):
  - App name: `Oasis` (must match the name on the homepage)
  - Support email and developer contact: `OasisMontour@outlook.com`, or a Google account you check
  - App logo: the Oasis logo, 120×120 PNG
  - Application home page: `https://YOUR-DOMAIN/`
  - Privacy policy: `https://YOUR-DOMAIN/privacy`
  - Terms of service: `https://YOUR-DOMAIN/terms`
  - Authorized domains: `YOUR-DOMAIN` and your Supabase project domain (`<ref>.supabase.co`)
- [ ] The **homepage**, without signing in, must say what Oasis does and link to the privacy policy.
- [ ] The **privacy policy** must say how Google user data is used. Section 6 of `docs/legal/privacy-policy.md`
      already has the Limited Use statement Google looks for. Turn off the "draft" banner (`LEGAL_DRAFT` in
      `src/legal/config.ts`) once it has been reviewed.
- [ ] **Publishing status:** switch from *Testing* to *In production*, then press **Prepare for verification**.
- [ ] Scopes listed on the consent screen must match exactly what the app requests: the 4 below, plus `openid`, `email`, `profile`.

### Scope justifications (paste one per scope)

**`classroom.courses.readonly`**
> Oasis is a video-lesson tool for teachers. After a teacher connects Google Classroom, Oasis reads the list of
> classes they teach so they can choose which class to assign a lesson or game to. We only read the class name, section
> and ID. We never change classes. Students are never asked for this scope.

**`classroom.rosters.readonly`**
> To show a teacher which students finished a lesson and their scores, Oasis reads the roster of the classes the teacher
> chose. This is the only way students get into Oasis classes: there are no manual rosters or join codes, so the class
> always matches the school's records. Read-only; Oasis never adds or removes students.

**`classroom.profile.emails`**
> When a student signs in to Oasis with Google, we match them to the roster by email address, so their work shows up
> for the right teacher. Without the email in the roster, students can't be matched and the teacher's results would
> be empty. Emails are never shown to other students and never sent to AI services.

**`classroom.coursework.students`**
> When a teacher chooses "Post to Classroom", Oasis creates an assignment in that class with a link to the lesson and
> its due date, saved as a draft so the teacher can review it before students see it. Oasis only creates and updates
> coursework it made itself, and only when the teacher asks.

**Why the narrower scopes aren't enough** (Google asks this):
> We use the read-only versions of the course and roster scopes. `coursework.students` is the narrowest scope that allows
> creating an assignment. `coursework.me` is for students submitting their own work, not teachers posting assignments.

### Demo video (unlisted YouTube link, 2 to 4 minutes)

Google rejects a video that doesn't show each of these. Record in English, at full screen, with the address bar visible.

1. Open `https://YOUR-DOMAIN/` and point out the privacy policy link.
2. Sign in as a teacher. Show the **Google consent screen**, with the app name and **all 4 Classroom scopes** readable (zoom in).
   The client ID in the address bar must be the production one.
3. **`courses.readonly`:** show the class picker listing the teacher's Classroom classes.
4. **`rosters.readonly` + `profile.emails`:** open a class and show the student list imported from Classroom.
   Then sign in as a student in another browser and show their result appearing for the teacher.
5. **`coursework.students`:** assign a lesson with "Post to Classroom", then open Google Classroom and show the draft assignment it made.
6. Show where a teacher disconnects Google (Settings) and where to read the privacy policy.

### What happens next

Google emails the project owner's address and the developer contact. They often ask follow-up questions; reply in the same
email thread within a few days or the review closes. Sensitive-scope reviews usually take 2 to 6 weeks. None of these
scopes are *restricted*, so no paid security assessment is needed.

## Part B: email to district IT (send now)

> **Subject:** Please trust the Oasis app in Google Admin (OAuth client ID inside)
>
> Hi,
>
> Teachers at our school are piloting Oasis, a video-lesson tool that works with Google Classroom. Google is blocking
> sign-in because the app isn't trusted in our Google Workspace yet. Students under 18 can't use any third-party app
> until an admin allows it.
>
> Could you add it as a trusted app?
>
> 1. Google Admin console → Security → Access and data control → **API controls** → **Manage Third-Party App Access**
> 2. **Add app** → **OAuth App Name Or Client ID** → paste: `PASTE-THE-OAUTH-CLIENT-ID-HERE.apps.googleusercontent.com`
> 3. Select the Oasis app, apply it to the whole organization (or the teacher and student OUs), and choose **Trusted**.
>
> What Oasis asks for: sign-in (name and email) for everyone, plus read-only class and roster access and the ability to
> post assignments for teachers only. It doesn't sell data, show ads, or train AI on student data. Our privacy policy
> and student data notice: https://YOUR-DOMAIN/privacy and https://YOUR-DOMAIN/schools. We can also sign
> the district's data privacy agreement.
>
> Thanks,
> Ty Black

Find the client ID in Cloud Console → APIs & Services → Credentials → the "Web client" used by Supabase Auth.

## After both are done

- Test sign-in with one real student account and one teacher account from the district.
- Raise or remove the 100-user note in `docs/SETUP.md` once Google approves.
