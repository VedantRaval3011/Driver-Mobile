import { createContext, useContext } from 'react';

interface AuthContextType {
  signIn: (token: string, user: any) => Promise<void>;
  signOut: () => Promise<void>;
  userToken: string | null;
  userData: any;
}

export const AuthContext = createContext<AuthContextType>({
  signIn: async () => {},
  signOut: async () => {},
  userToken: null,
  userData: null,
});

export const useAuth = () => useContext(AuthContext);
