const WORKER_URL = 'https://divine-recipe-af96.thlurte.workers.dev';

export const sendWaitlistEmail = async (email: string) => {
    try {
        const response = await fetch(WORKER_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ email })
        });

        if (!response.ok) {
            const errorData = await response.json();
            throw new Error(errorData.error || 'Failed to send email');
        }

        return await response.json();
    } catch (error) {
        console.error('Error sending waitlist email:', error);
        throw error;
    }
};
