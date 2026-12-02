import AsyncStorage from '@react-native-async-storage/async-storage';
import { createRememberedAccountStorage } from './rememberedAccountStorage';

export const rememberedLogin = createRememberedAccountStorage(AsyncStorage);
