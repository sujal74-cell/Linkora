export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const { email, otp } = req.body || {};
  if (!email || !otp) return res.status(400).json({ error: 'Email and OTP required' });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return res.status(501).json({ error: 'Email provider not configured' });

  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: process.env.OTP_FROM_EMAIL || 'Linkora <onboarding@resend.dev>',
        to: [email],
        subject: 'Your Linkora verification code',
        html: `<p>Your Linkora registration OTP is <strong>${otp}</strong>. It expires in 10 minutes.</p>`
      })
    });
    if (!r.ok) return res.status(502).json({ error: 'Failed to send email' });
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: e.message });
  }
}
