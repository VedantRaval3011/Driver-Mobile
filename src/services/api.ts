import AsyncStorage from '@react-native-async-storage/async-storage';

// UPDATE THIS TO YOUR BACKEND URL
const API_BASE_URL = 'http://10.0.2.2:3000'; // Android emulator localhost
// For real device, use your actual server URL:
// const API_BASE_URL = 'https://your-domain.com';

class ApiService {
  private async getAuthToken(): Promise<string | null> {
    return await AsyncStorage.getItem('authToken');
  }

  private async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<T> {
    const token = await this.getAuthToken();
    
    const headers: HeadersInit = {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    };

    const response = await fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      headers,
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }));
      throw new Error(error.error || error.message || 'Request failed');
    }

    return response.json();
  }

  // Auth - simplified for demo
  async login(username: string, password: string) {
    // For demo, just return a mock user
    // In production, implement proper NextAuth credentials flow
    return {
      token: 'demo-token',
      user: { name: username, id: '1' }
    };
  }

  // Call Logs
  async syncCallLogs(logs: any[]): Promise<{ success: boolean; message: string; inserted: number }> {
    return this.request('/api/call-logs', {
      method: 'POST',
      body: JSON.stringify({ logs }),
    });
  }

  async getCallLogs(page = 1, limit = 50): Promise<{ callLogs: any[]; pagination: any }> {
    return this.request(`/api/call-logs?page=${page}&limit=${limit}`);
  }
}

export const api = new ApiService();
export { API_BASE_URL };
