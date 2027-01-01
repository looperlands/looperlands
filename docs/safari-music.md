# Safari music playback

Background music is now loaded when its area or server music selection is requested, including on Safari and mobile. It no longer waits for every sound effect and music asset to load. Area changes switch tracks on one looping audio element; leaving an area still fades out. Map streams reuse a separate element so the two music settings remain independent. Long songs stream without a full Web Audio download and decode.

The player handles both rejected `play()` promises and synchronous playback errors. It retries the requested track directly on a click, tap (`touchend`), or key press, and when a paused page becomes visible or the media becomes ready. A pending attempt is reused rather than duplicated. Disabling playback cancels retry intent, so a late promise or readiness event cannot restart a stopped track.

This follows [WebKit's autoplay guidance](https://webkit.org/blog/7734/auto-play-policy-changes-for-macos/): handle the playback promise and reuse the media element because autoplay permission applies per element. Browser autoplay preferences still apply; if an initial attempt is blocked, interact with the game to start the requested music.

Stream polling starts when the map is ready. Empty responses and disabling Stream Music stop the stream and allow enabled area music to return. Starting a stream suspends area music while keeping sound effects available. Map changes stop the previous poll and stream; outdated responses cannot replace the current track. Slow requests do not overlap and have a 10-second timeout.

## Manual Safari checks

1. Enable Game Music and enter a music area. If needed, click, tap, or press a movement key; music should start without leaving and re-entering the area.
2. Move between music areas, then leave and return. Verify the expected track, looping, and fade-out without an old timer muting a new track.
3. Disable and enable Game Music. Disabled music must stay stopped through movement and clicks; enabling resumes the current area.
4. In a map with Stream Music, confirm the stream starts after interaction, repeats without restarting on each poll, and changes to a new configured track.
5. Disable and enable Stream Music. It should stop and restart immediately; Game Music and sound-effect preferences should remain intact.
6. Change maps while a stream request is pending. The old song must not restart. Switch away from Safari and return; paused requested music should recover on return or the next interaction.

Automated tests cover blocked playback, pending and stale attempts, element reuse, readiness, visibility, settings, stream polling, and navigation cleanup. They do not replace an audible retest in native Safari.

## iPhone effects and ambience

On touch devices running Safari, enabling game audio or starting a music stream requests the playback audio session when the browser exposes a default session. This lets Web Audio effects and ambience use the same playback category as music in [Silent Mode](https://bugs.webkit.org/show_bug.cgi?id=251532#c6). Once game audio is disabled and no stream is active, the game releases a session it selected. Taps reach the audio handlers before game controls can consume them. On return to Safari, the game retries suspended or interrupted audio, with another attempt on the next tap.

On touch Safari, local tracks and same-origin streams use Web Audio gain for the Music slider and fades, even when the playback session already exists or the Audio Session API is unavailable. The player can connect a track requested before the first unlock without restarting it. HTML fallback effects use the effects bus when available.

External streams keep native playback because [Web Audio can silence cross-origin sources](https://www.w3.org/TR/webaudio-1.0/#MediaElementAudioSourceNode-security). The slider explicitly mutes native playback at zero. Intermediate levels depend on browser support for media element volume.

On an iPhone, enable **Game audio** and set **Music**, **Sound effects** and **Ambience** above zero. Tap an on-screen control, hit a mob, pick up loot and walk close to an ambient source. Repeat in Silent Mode and after leaving and returning to Safari. Check that lowering Music leaves hits and ambience audible and that muting each channel affects only that channel.

Repeat with **Stream Music** enabled and **Game audio** off. Check that a same-origin stream responds to the Music slider and resumes after switching apps. On older iOS versions without Audio Session support, also check playback with the ringer on.
