import * as Haptics from 'expo-haptics';
import { Alert, Platform } from 'react-native';

const isWeb = Platform.OS === 'web';

/**
 * Haptic tap in a web app. Android browsers support navigator.vibrate.
 * Safari on iPhone does not, but since iOS 18 toggling an
 * <input type="checkbox" switch> plays the system switch haptic, so a
 * hidden one is toggled through its label. Must run inside a user gesture;
 * does nothing where neither works.
 */
let hapticLabel: HTMLLabelElement | null = null;
export function webHaptic() {
  if (typeof document === 'undefined') return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
      return;
    }
    if (!hapticLabel) {
      const id = 'hf-haptic-switch';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.id = id;
      input.tabIndex = -1;
      input.setAttribute('switch', '');
      hapticLabel = document.createElement('label');
      hapticLabel.htmlFor = id;
      const wrap = document.createElement('div');
      wrap.setAttribute('aria-hidden', 'true');
      wrap.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none';
      wrap.append(input, hapticLabel);
      document.body.appendChild(wrap);
    }
    hapticLabel.click();
  } catch {
    // Haptics are a nicety
  }
}

function showAlert(title: string, message?: string) {
  if (isWeb) {
    // Use browser-native alert on web
    window.alert(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
}

function showConfirm(title: string, message: string, onConfirm: () => void, onCancel?: () => void) {
  if (isWeb) {
    // Use browser-native confirm on web
    const result = window.confirm(`${title}\n\n${message}`);
    if (result) {
      onConfirm();
    } else if (onCancel) {
      onCancel();
    }
  } else {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: onCancel },
      { text: 'Confirm', style: 'destructive', onPress: onConfirm },
    ]);
  }
}

export const feedback = {
  alert(title: string, message?: string) {
    showAlert(title, message);
  },

  async success(message?: string, title = 'Success') {
    if (!isWeb) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      webHaptic();
    }
    if (message) {
      showAlert(title, message);
    }
  },

  async error(message: string, title = 'Error') {
    if (!isWeb) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } else {
      webHaptic();
    }
    showAlert(title, message);
  },

  async warning(message: string, title = 'Warning') {
    if (!isWeb) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    } else {
      webHaptic();
    }
    showAlert(title, message);
  },

  async selection() {
    if (!isWeb) {
      await Haptics.selectionAsync();
    } else {
      webHaptic();
    }
  },

  confirm(
    title: string,
    message: string,
    onConfirm: () => void,
    onCancel?: () => void
  ) {
    showConfirm(title, message, onConfirm, onCancel);
  },
};

export const validate = {
  number(value: string, minValue = 0): { valid: boolean; parsed: number } {
    const parsed = parseFloat(value);
    const valid = !isNaN(parsed) && parsed > minValue;
    return { valid, parsed };
  },

  required(value: string): boolean {
    return value.trim().length > 0;
  },
};
