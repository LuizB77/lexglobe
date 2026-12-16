// AI features go through our own server function, which holds the API key
export async function askClaude(task, inputs) {
  const response = await fetch('/api/claude', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ task, inputs }),
  })
  if (!response.ok) throw new Error(`AI unavailable: ${response.status}`)
  const { text } = await response.json()
  if (!text) throw new Error('AI returned no text')
  return text
}
