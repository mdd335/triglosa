#!/bin/sh
# macOS asks again every 30 days whether a program may record the screen
# ("… is requesting to bypass the system private window picker"), and the
# question stands over everything a screenshot is meant to show. The next
# asking is the last one plus a span (30 days, in seconds), worked out anew
# with every picture: the date and the span are both set far out. Run in the
# VM (shot.sh does, before every picture): pushes the next asking of Driver
# and of Triglosa far out. Written through `defaults`, not into the file:
# the preferences service holds the file and writes back what it holds;
# and with the recording service stopped first, at once and as root (the VM
# lets admin do so without a password), for it keeps its own copy and writes
# it back with every picture and as it quits.
p="$HOME/Library/Group Containers/group.com.apple.replayd/ScreenCaptureApprovals"
stopped=
for id in test.vm.driver de.mdd335.triglosa; do
  defaults read "$p" "$id" >/dev/null 2>&1 || continue
  [ "$(defaults read "$p" "$id" | grep -cE 'PrivacyHintDate = "2100|PrivacyHintPolicy = 2000000000;')" = 2 ] && continue
  [ -n "$stopped" ] || { sudo -n pkill -9 -x replayd; stopped=1; }
  defaults write "$p" "$id" -dict-add kScreenCapturePrivacyHintDate -date "2100-01-01 00:00:00 +0000" \
    kScreenCapturePrivacyHintPolicy -int 2000000000
done
true
