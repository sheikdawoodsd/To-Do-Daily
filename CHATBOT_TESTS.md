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
