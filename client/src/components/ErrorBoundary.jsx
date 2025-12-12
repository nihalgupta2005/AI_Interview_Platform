import React from 'react';

class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false, error: null, errorInfo: null };
    }

    static getDerivedStateFromError(error) {
        return { hasError: true };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({ error, errorInfo });
        // Log to console in development
        console.error('ErrorBoundary caught an error:', error, errorInfo);
    }

    render() {
        if (this.state.hasError) {
            return (
                <div className="flex flex-col items-center justify-center h-screen bg-gray-900 text-white p-8 text-center">
                    <div className="bg-red-900 p-8 rounded-lg max-w-2xl border-2 border-red-500 shadow-2xl">
                        <h1 className="text-4xl font-bold mb-4">Something Went Wrong</h1>
                        <p className="text-xl mb-6">
                            The application encountered an unexpected error.
                        </p>
                        <p className="mb-8 text-gray-300 text-sm">
                            {this.state.error?.message || 'Unknown error'}
                        </p>
                        <div className="flex gap-4 justify-center">
                            <button
                                onClick={() => window.location.reload()}
                                className="bg-blue-600 hover:bg-blue-700 px-6 py-3 rounded font-bold transition-colors"
                            >
                                Reload Page
                            </button>
                            <button
                                onClick={() => window.location.href = '/'}
                                className="bg-gray-600 hover:bg-gray-700 px-6 py-3 rounded font-bold transition-colors"
                            >
                                Back to Home
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

export default ErrorBoundary;
