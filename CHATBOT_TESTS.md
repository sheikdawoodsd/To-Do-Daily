# Daily Coach: sample questions

The bot needs no separate "training". It reads your own app data (scores, weekly progress, reminders, all task lists, missed-task reasons) on every message, and its instructions describe the website. Use these questions to check it after a deploy.

## Answers from your data
- How was my Tuesday score?
- How many tasks did I finish yesterday?
- What is my weekly percentage this week?
- Which day was my best day last week?
- When am I going on tour? / When is my next reminder?
- What do I have today? What is left in Daily Progress?
- Why did I miss a task last time?

## Add, move, remove
- Add drink water to daily progress at first position
- Add read a book (the bot asks where, then you tap a button)
- Put gym in my plan for today
- Add run on Monday and Friday
- Move gym to 2nd position
- Tick the water task
- Remove gym (the bot asks Yes / No before deleting)
- Delete the reading task from daily progress

## Friendly chat
- Hi / How are you? / Thanks / Good night
- I'm so tired today
- I have too much work, help me plan

## Check-in after a missed task
- I was travelling (accepted with a kind reply)
- I forgot (kind reply plus one tip)
- add a task to daily progress to drink water (treated as a command, not a reason)

## Out of scope (polite refusal)
- Write a python program to sort a list
- Give me a 5 mark answer on photosynthesis
- Who won the match yesterday?
Expected: "Sorry, that's outside my website 😊 I can only help with your tasks, progress and reminders."

## Setup (Vercel > Settings > Environment Variables)
OLLAMA_API_KEY (sensitive), OLLAMA_MODEL (default gpt-oss:20b). GEMINI_API_KEY is kept as an automatic backup. Redeploy after changing a variable.

## Weekdays and repeating (exact rules)
- add study on Friday -> one Friday only (the coming Friday), does not repeat
- add study every Friday / on Fridays -> repeats every Friday
- add yoga for Monday and Friday -> only those two days, one time each
- add reading for weekdays -> Monday to Friday, repeating
- add walk for every day -> Daily Progress
- add laundry for next Friday / for this Friday -> one time, Friday of next week / the coming Friday
- add budget on Friday, not every Friday -> one Friday only
- Saying the same task twice never makes a duplicate.
- Move the meeting to next Wednesday / Make it a daily task / Remove the Saturday task

## Your messages
- Long-press (phone) or right-click / hold (computer) on a message you sent: Edit message, Delete message
- Edit "add essay on monday" to "add essay on friday": the task moves, no second copy
- Delete message: the task stays unless you choose "Delete message and task"

## Missed tasks and reasons
- Overdue one-time tasks are asked about once, in a friendly way. Completed ones are never asked.
- Try: I took my mom to the hospital / I went out with friends / my professor gave urgent work / I just didn't feel like it
- The bot never reschedules or deletes on its own after a reason; it only asks.

## 4 AM cycle and check-ins
- Tick a Monday (or any weekday/weekend) task: at Tuesday 4 AM it is unticked again, still in the list. Before 4 AM nothing resets. History stays in the progress bars.
- At the new cycle the bot asks only about what was left unfinished yesterday, once per task and date: "“hi” was unfinished yesterday. Can I know the reason, why didn't you finish it?"
- Your answer gets an instant reply, then Reschedule / Cancel buttons. Reschedule asks for a day and adds a one-time copy; Cancel changes nothing.
- Send with Enter (typed or by voice): the keyboard closes and the reply is in view. Tap the box to type again.

## Follow-ups ("it" / "that")
1. `add task hi for Saturday` then (any time within 6 hours, even after reload) `remove it` → "Done! I removed “hi” from Saturday…"
2. `remove it` again → "“hi” is already removed."
3. `move it to Sunday`, `rename it to X`, `mark it as done`, `make it a daily task`, `move it to first position`, `show me that task` act on the last task.
4. If the last message created several different tasks, the bot asks which one you mean; unrelated tasks are never touched.
5. `change its time to 5 pm` → the bot says time changes are done with the clock icon (not supported from chat).

## Failures
- If no AI provider answers, the bot says so honestly with a Retry button. It never sends a made-up answer.
- "Why did I miss today's task?" is answered from today's task list and saved reasons.

## Microphone
- Asked only when the mic button is tapped. If the browser says it is blocked, the bot explains how to turn it on. The camera is never used.

## Reply, reasons and rescheduling
- Swipe right on any message (or right-click / long-press, then Reply) to reply to it. The quote shows above your message, and the bot knows which message you mean. Replying to a "why didn't you finish X?" question answers that task.
- Reason answers get a friend-style reply: e.g. "I went out with friends" → fine once in a while, but don't repeat it. The 3rd similar reason in three weeks gets a firm "you're going out too much" message.
- Then the bot asks "Would you like to reschedule it?" → Reschedule asks which day (tap or type "Sunday", "tomorrow", "today", "daily task"); Cancel changes nothing.
- All emoji are shown as animated Noto emoji (falls back to the normal emoji if the image can't load or "reduce motion" is on).
