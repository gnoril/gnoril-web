import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { LoginForm, useAuthStore } from '@/components/auth';

export function LoginPage() {
    const navigate = useNavigate();
    const { user, isInitialized, checkAuth } = useAuthStore();

    // Clear logout intent flag when login page loads - user wants to log in again
    useEffect(() => {
        const wasLogoutIntent = sessionStorage.getItem('gnoril_logout_intent');
        if (wasLogoutIntent) {
            console.log('[LoginPage] Clearing logout intent flag for fresh login');
            sessionStorage.removeItem('gnoril_logout_intent');
        }
    }, []);

    console.log('[LoginPage] Rendering..., user:', user?.email, 'isInitialized:', isInitialized);

    // Redirect to dashboard if already authenticated
    useEffect(() => {
        if (isInitialized && user) {
            console.log('[LoginPage] Already authenticated, redirecting to dashboard');
            navigate('/', { replace: true });
        }
    }, [isInitialized, user, navigate]);

    // Check if we just logged in (recent login) - need to verify session
    const justLoggedInStr = sessionStorage.getItem('gnoril_just_logged_in');
    const loginTimestamp = justLoggedInStr ? parseInt(justLoggedInStr, 10) : 0;
    const isRecentLogin = loginTimestamp > 0 && (Date.now() - loginTimestamp < 10000);

    // If not initialized or recent login, trigger auth check
    useEffect(() => {
        if (!isInitialized || (isRecentLogin && !user)) {
            console.log('[LoginPage] Checking auth state...');
            checkAuth();
        }
    }, [isInitialized, user, checkAuth, isRecentLogin]);

    const handleSuccess = () => {
        console.log('[LoginPage] Login success, navigating to dashboard');
        navigate('/', { replace: true });
    };

    const handleSocialLogin = async (provider: 'google' | 'microsoft' | 'github') => {
        console.log('[LoginPage] Social login clicked:', provider);
        try {
            window.location.href = `/auth/social/${provider}/init?flow_type=login`;
        } catch (err) {
            console.error('Social login init failed:', err);
        }
    };

    // Show loading while checking auth
    if (!isInitialized) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800 px-4">
                <div className="text-center">
                    <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
                    <p className="text-muted-foreground">Checking authentication...</p>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-slate-50 to-slate-100 dark:from-slate-900 dark:to-slate-800 px-4">
            <LoginForm
                onSuccess={handleSuccess}
                onSocialLoginClick={handleSocialLogin}
            />
        </div>
    );
}
