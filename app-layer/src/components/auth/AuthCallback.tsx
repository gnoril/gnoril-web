import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { LoadingScreen } from './LoadingScreen';

export function AuthCallback() {
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const setToken = useAuthStore(state => state.setToken);
    const [status, setStatus] = useState<string>("Initializing...");
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        const accessToken = searchParams.get('access_token');
        const refreshToken = searchParams.get('refresh_token');
        const idToken = searchParams.get('id_token') || undefined;
        const expiresIn = searchParams.get('expires_in');

        if (accessToken) {
            setStatus("Token found. Saving...");

            try {
                // Save tokens
                setToken(
                    accessToken,
                    refreshToken || undefined,
                    expiresIn ? parseInt(expiresIn, 10) : undefined,
                    idToken
                );

                setStatus("Token saved. Verifying session (checkAuth)...");

                // Wait for checkAuth to complete or fail
                // Since checkAuth is async and updating store, we can verify by checking store state?
                // Or just wait a bit.

                // Let's delay redirection to allow reading the status
                setTimeout(() => {
                    setStatus("Redirecting to dashboard...");
                    navigate('/dashboard', { replace: true });
                }, 2000);

            } catch (e: any) {
                console.error("Error saving token", e);
                setError(e.message || "Failed to save token");
            }
        } else {
            setError("No access token found in URL");
        }
    }, [searchParams, setToken, navigate]);

    if (error) {
        return (
            <div className="flex flex-col items-center justify-center h-screen space-y-4 p-8 bg-red-50 text-red-900">
                <h1 className="text-2xl font-bold">Authentication Error</h1>
                <p>{error}</p>
                <div className="bg-white p-4 rounded border text-xs overflow-auto max-w-lg">
                    <p>URL Params: {searchParams.toString()}</p>
                </div>
                <button onClick={() => navigate('/auth/login')} className="px-4 py-2 bg-red-600 text-white rounded hover:bg-red-700">
                    Back to Login
                </button>
            </div>
        );
    }

    return (
        <div className="flex flex-col items-center justify-center h-screen space-y-4">
            <LoadingScreen message={status} />
            <div className="max-w-md text-xs text-gray-500 text-center px-4">
                <p>Please wait while we secure your session...</p>
                <p className="mt-2 opacity-50">Token: {searchParams.get('access_token')?.substring(0, 10)}...</p>
            </div>
        </div>
    );
}
