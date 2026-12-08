import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  SafeAreaView,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import colors from '../theme/colors';
import { trackEvent } from '../lib/analytics';
import { AUTH_CALLBACK_WEB_URL } from '../constants/authUrls';
import { resendConfirmationEmail } from '../lib/resendConfirmation';
import { useAuth } from '../context/AuthContext';
import AppleSignInButton from '../components/AppleSignInButton';
import GoogleSignInButton from '../components/GoogleSignInButton';

function isDuplicateSignupError(error) {
  if (!error) return false;
  const msg = String(error.message || '').toLowerCase();
  return (
    error.status === 422 ||
    error.code === 'user_already_exists' ||
    msg.includes('already registered') ||
    msg.includes('already exists') ||
    msg.includes('user already')
  );
}

function isDuplicateSignupResponse(data) {
  return data?.user != null && (!data.user.identities || data.user.identities.length === 0);
}

export default function Signup({ supabase, tier, onSuccess, onBack, onGoToLogin, onGoToForgotPassword }) {
  const { setPendingPremiumSubscribe } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkEmailFor, setCheckEmailFor] = useState(null);
  const [alreadyHasAccount, setAlreadyHasAccount] = useState(false);
  const [resending, setResending] = useState(false);

  const handleSignup = async () => {
    const e = email.trim();
    const p = password;
    if (!e || !p) {
      Alert.alert('Missing fields', 'Please enter email and password.');
      trackEvent('signup_failed', { reason: 'missing_fields' });
      return;
    }
    if (p.length < 6) {
      Alert.alert('Password too short', 'Use at least 6 characters.');
      trackEvent('signup_failed', { reason: 'password_too_short' });
      return;
    }
    if (!supabase) {
      Alert.alert('Supabase not configured', 'Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to .env');
      return;
    }
    setLoading(true);
    setAlreadyHasAccount(false);
    try {
      const { data, error } = await supabase.auth.signUp(
        {
          email: e,
          password: p,
          options: {
            emailRedirectTo: AUTH_CALLBACK_WEB_URL,
          },
        }
      );
      if (error) {
        if (isDuplicateSignupError(error)) {
          setAlreadyHasAccount(true);
          trackEvent('signup_failed', { reason: 'duplicate_account' });
          return;
        }
        throw error;
      }
      if (isDuplicateSignupResponse(data)) {
        setAlreadyHasAccount(true);
        trackEvent('signup_failed', { reason: 'duplicate_account' });
        return;
      }
      trackEvent('signup_success', { tier });
      if (data.session) {
        // User is immediately logged in (email confirmation disabled)
        if (tier === 'premium') {
          setPendingPremiumSubscribe(true);
        }
        onSuccess?.();
      } else {
        // Email confirmation required – show check-your-email screen
        setCheckEmailFor(e);
      }
    } catch (err) {
      trackEvent('signup_failed', { reason: 'error', error: err.message || 'unknown' });
      Alert.alert('Sign up failed', err.message || 'Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (checkEmailFor) {
    return (
      <View style={styles.screen}>
        <SafeAreaView style={styles.safeArea}>
          <View style={styles.container}>
            <Text style={styles.title}>Check your email</Text>
            <Text style={styles.subtitle}>
              We sent a confirmation link to {checkEmailFor}. Click the link to verify your account, then come back to sign in.
            </Text>
            <Pressable
              style={styles.button}
              onPress={() => {
                setCheckEmailFor(null);
                (onGoToLogin ?? onBack)?.();
              }}
            >
              <Text style={styles.buttonText}>Go to sign in</Text>
            </Pressable>
            <Pressable
              style={[styles.linkBtn, { marginTop: 12, alignSelf: 'center' }]}
              disabled={resending}
              onPress={async () => {
                setResending(true);
                try {
                  await resendConfirmationEmail(supabase, checkEmailFor, 'signup_check_email');
                  Alert.alert('Email sent', `We sent a new confirmation link to ${checkEmailFor}.`);
                } catch (err) {
                  Alert.alert('Could not resend', err.message || 'Please try again in a minute.');
                } finally {
                  setResending(false);
                }
              }}
            >
              <Text style={styles.linkText}>
                {resending ? 'Sending…' : "Didn't get it? Resend email"}
              </Text>
            </Pressable>
          </View>
        </SafeAreaView>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <Pressable onPress={onBack} style={styles.backBtn} hitSlop={12}>
            <Text style={styles.backText}>← Back</Text>
          </Pressable>

          <Text style={styles.title}>Create account</Text>
          <Text style={styles.subtitle}>
            {tier === 'premium'
              ? 'Create your Cavaro account, then subscribe for Premium.'
              : 'Create a free account to back up your collection.'}
          </Text>

          <AppleSignInButton
            label="Continue with Apple"
            intent="signup"
            disabled={loading}
            onDone={() => {
              trackEvent('guest_signup_method_selected', { method: 'apple' });
              onSuccess?.();
            }}
          />

          <GoogleSignInButton
            label="Continue with Google"
            intent="signup"
            disabled={loading}
            onDone={() => {
              trackEvent('guest_signup_method_selected', { method: 'google' });
              onSuccess?.();
            }}
          />

          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or sign up with email</Text>
            <View style={styles.dividerLine} />
          </View>

          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Email"
              placeholderTextColor={colors.placeholderText}
              value={email}
              onChangeText={(text) => {
                setEmail(text);
                setAlreadyHasAccount(false);
              }}
              textContentType="emailAddress"
              autoComplete="email"
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
              importantForAutofill="yes"
              editable={!loading}
              returnKeyType="next"
            />
          </View>
          <View style={styles.inputWrap}>
            <TextInput
              style={styles.input}
              placeholder="Password (min 6 characters)"
              placeholderTextColor={colors.placeholderText}
              value={password}
              onChangeText={(text) => {
                setPassword(text);
                setAlreadyHasAccount(false);
              }}
              textContentType="newPassword"
              autoComplete="password-new"
              passwordRules="minlength: 6;"
              autoCapitalize="none"
              autoCorrect={false}
              importantForAutofill="yes"
              secureTextEntry
              editable={!loading}
              returnKeyType="done"
              onSubmitEditing={handleSignup}
            />
          </View>

          <Pressable
            style={[styles.button, loading && styles.buttonDisabled]}
            onPress={handleSignup}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text style={styles.buttonText}>Sign up</Text>
            )}
          </Pressable>

          {alreadyHasAccount && (
            <View style={styles.alreadyAccountBlock}>
              <Text style={styles.errorText}>You already have an account with us.</Text>
              <Pressable
                style={styles.linkBtn}
                onPress={() => onGoToForgotPassword?.(email.trim())}
              >
                <Text style={styles.linkText}>Forgot password?</Text>
              </Pressable>
            </View>
          )}

          {/*
            Mirrors Login's "Don't have an account? Sign up". Without it a guest
            who taps the account icon lands here (AuthStack opens on Signup when
            signupRequested is set) with only a Back button, so a returning user
            who chose "Explore Cavaro" had no route to sign in at all.
          */}
          <View style={styles.signInRow}>
            <Text style={styles.signInHint}>Already have an account?</Text>
            <Pressable onPress={() => onGoToLogin?.()} hitSlop={8} disabled={loading}>
              <Text style={styles.signInLink}> Sign in</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.screenBg,
  },
  safeArea: {
    flex: 1,
  },
  container: {
    flex: 1,
    padding: 24,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    padding: 24,
  },
  backBtn: {
    alignSelf: 'flex-start',
    marginBottom: 24,
  },
  backText: {
    fontSize: 16,
    color: colors.primary,
  },
  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 15,
    color: colors.textSecondary,
    marginBottom: 24,
  },
  inputWrap: {
    backgroundColor: colors.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    marginBottom: 16,
  },
  input: {
    padding: 16,
    fontSize: 16,
    color: colors.textPrimary,
  },
  button: {
    backgroundColor: colors.primary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
  },
  signInRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    flexWrap: 'wrap',
    marginTop: 20,
  },
  signInHint: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  signInLink: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.primary,
  },
  alreadyAccountBlock: {
    marginTop: 20,
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontSize: 15,
    color: colors.warning,
    textAlign: 'center',
  },
  linkBtn: {
    paddingVertical: 8,
  },
  linkText: {
    fontSize: 15,
    color: colors.primary,
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 8,
    marginBottom: 20,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.cardBorder,
  },
  dividerText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginHorizontal: 16,
  },
});
