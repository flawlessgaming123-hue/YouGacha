import { render } from '@testing-library/react-native';
import GachaHubScreen from '../app/(tabs)/index';
import CollectionScreen from '../app/(tabs)/collection';
import MarketScreen from '../app/(tabs)/market';
import BattleScreen from '../app/(tabs)/battle';
import DiscoverScreen from '../app/(tabs)/discover';

jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  const { createElement } = require('react');
  return {
    SafeAreaView: ({ children }: { children: unknown }) =>
      createElement(View, null, children),
    useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  };
});

describe('Placeholder tab screens render', () => {
  it('renders GachaHubScreen', () => {
    const { getByText } = render(<GachaHubScreen />);
    expect(getByText('Gacha Hub')).toBeTruthy();
  });

  it('renders CollectionScreen', () => {
    const { getByText } = render(<CollectionScreen />);
    expect(getByText('Collection')).toBeTruthy();
  });

  it('renders MarketScreen', () => {
    const { getByText } = render(<MarketScreen />);
    expect(getByText('Marketplace')).toBeTruthy();
  });

  it('renders BattleScreen', () => {
    const { getByText } = render(<BattleScreen />);
    expect(getByText('Algorithm Clash')).toBeTruthy();
  });

  it('renders DiscoverScreen', () => {
    const { getByText } = render(<DiscoverScreen />);
    expect(getByText('Discovery')).toBeTruthy();
  });
});
