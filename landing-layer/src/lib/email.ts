export const sendWaitlistEmail = async (email: string) => {
    try {
        const response = await fetch('/api/email', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                from: 'Gnoril <onboarding@resend.dev>', // Use resend.dev for testing, or configurable domain
                to: ['delivered@resend.dev'], // For testing/waitlist notification. 
                // In a real waitlist, this might go to an admin email 
                // OR send a confirmation to the user. 
                // For now, let's assume we want to notify OURSELVES or add them to a list (via audience API usually, but user asked for email).
                // Let's implement sending an email TO THE ADMIN for now, or to the user?
                // The user said "when a user enters their email... I should be able to receive it".
                // So the email goes TO THE ADMIN (me/user), FROM the system, CONTAINING the user's email.
                subject: 'New Waitlist Signup',
                html: `<p>New user joined the waitlist: <strong>${email}</strong></p>`
            })
        });

        if (!response.ok) {
            throw new Error('Failed to send email');
        }

        return await response.json();
    } catch (error) {
        console.error('Error sending waitlist email:', error);
        throw error;
    }
};
