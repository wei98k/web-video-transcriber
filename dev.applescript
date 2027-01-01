on run argv
  set dest to item 1 of argv
  set marker to item 2 of argv
  if application "Google Chrome" is not running then error "Chrome is not running"
  tell application "Google Chrome"
    set w to make new window
    set wid to id of w
    set tid to id of active tab of w
    set answer to ""
    try
      set URL of tab id tid of window id wid to dest
      repeat 80 times
        delay 0.1
        set t to tab id tid of window id wid
        if URL of t is not dest and URL of t does not start with "chrome://newtab" then exit repeat
        if URL of t is dest and title of t starts with marker then
          set answer to title of t
          delay 1
          exit repeat
        end if
      end repeat
    end try
    if exists tab id tid of window id wid then close tab id tid of window id wid
    if exists tab id tid of window id wid then error "Temporary tab still open"
    return answer
  end tell
end run
