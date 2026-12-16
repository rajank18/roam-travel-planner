# Manual Voice Flow Test Script

Because Web Speech API (`SpeechRecognition` and `SpeechSynthesis`) requires real browser audio hardware and permissions, run these checks manually in **Chrome / Edge** (and verify fallback in **Firefox**):

1. **Permission & Idle State**
   - Open Roam in Chrome (`http://localhost:3000`).
   - Verify the mic button shows the idle icon and `Voice On` is enabled.
2. **Voice Planning**
   - Tap the mic button → grant microphone permission → observe the pulsing red listening state.
   - Say: *"Plan a 2-day trip from Bengaluru to Hampi under 4000 rupees."*
   - Confirm transcript appears, `/api/agent` runs, itinerary + budget + map update, and Roam speaks the concise summary.
3. **Barge-In (Interrupting TTS)**
   - While Roam is speaking a reply, tap the amber mic button (or submit text).
   - Confirm `speechSynthesis` stops immediately and listens/submits without overlap.
4. **Voice Patch Modification**
   - Say: *"Remove the second stop"* or *"Actually make it 1 day."*
   - Confirm only the requested part changes and the **What changed** banner lists the diff.
5. **Permission Denied & Unsupported Browser Fallback**
   - Block microphone permission in Chrome site settings and tap the mic button → confirm a clear notice appears and text input remains usable.
   - Open Roam in Firefox → confirm the mic button shows disabled/unsupported and the text box placeholder reflects text-only mode.
