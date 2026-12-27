import {
  NAVIGATION_DRAWER_WIDTH,
  NAVIGATION_RAIL_WIDTH,
  getWindowSizeClass,
} from '../hooks/desktop/useWindowSizeClass';

describe('getWindowSizeClass (Android Material 3 Window Size Classes)', () => {
  it('classifies compact phone portrait (< 600dp) with bottom navigation', () => {
    const info = getWindowSizeClass(390, 844);
    expect(info.widthClass).toBe('compact');
    expect(info.heightClass).toBe('medium');
    expect(info.navigationMode).toBe('bottom');
    expect(info.navigationRailWidth).toBe(0);
    expect(info.contentWidth).toBe(390);
    expect(info.columns).toBe(1);
    expect(info.isCompact).toBe(true);
    expect(info.isAtLeastMedium).toBe(false);
    expect(info.isLandscape).toBe(false);
    expect(info.isShortHeight).toBe(false);
  });

  it('classifies phone landscape (844x390) as expanded width with compact height', () => {
    const info = getWindowSizeClass(844, 390);
    expect(info.widthClass).toBe('expanded');
    expect(info.heightClass).toBe('compact');
    expect(info.navigationMode).toBe('rail');
    expect(info.navigationRailWidth).toBe(NAVIGATION_RAIL_WIDTH);
    expect(info.isLandscape).toBe(true);
    expect(info.isShortHeight).toBe(true);
  });

  it('classifies medium tablets and narrow Googlebook windows (600-839dp) with left rail', () => {
    const info = getWindowSizeClass(768, 1024);
    expect(info.widthClass).toBe('medium');
    expect(info.heightClass).toBe('expanded');
    expect(info.navigationMode).toBe('rail');
    expect(info.navigationRailWidth).toBe(NAVIGATION_RAIL_WIDTH);
    expect(info.contentWidth).toBe(768 - NAVIGATION_RAIL_WIDTH);
    expect(info.columns).toBe(2);
    expect(info.isAtLeastMedium).toBe(true);
    expect(info.isAtLeastExpanded).toBe(false);
    expect(info.isAtLeastLarge).toBe(false);
  });

  it('classifies expanded tablets and split-screen desktop windows (840-1199dp) with left rail', () => {
    const info = getWindowSizeClass(1024, 768);
    expect(info.widthClass).toBe('expanded');
    expect(info.navigationMode).toBe('rail');
    expect(info.navigationRailWidth).toBe(NAVIGATION_RAIL_WIDTH);
    expect(info.columns).toBe(2);
    expect(info.isAtLeastExpanded).toBe(true);
    expect(info.isAtLeastLarge).toBe(false);
  });

  it('classifies large Googlebook / laptop windows (1200-1599dp) with left drawer', () => {
    const info = getWindowSizeClass(1366, 768);
    expect(info.widthClass).toBe('large');
    expect(info.navigationMode).toBe('drawer');
    expect(info.navigationRailWidth).toBe(NAVIGATION_DRAWER_WIDTH);
    expect(info.contentWidth).toBe(1366 - NAVIGATION_DRAWER_WIDTH);
    expect(info.columns).toBe(3);
    expect(info.isAtLeastLarge).toBe(true);
  });

  it('classifies extraLarge external displays (>= 1600dp) with 4 columns and left drawer', () => {
    const info = getWindowSizeClass(1920, 1080);
    expect(info.widthClass).toBe('extraLarge');
    expect(info.heightClass).toBe('expanded');
    expect(info.navigationMode).toBe('drawer');
    expect(info.navigationRailWidth).toBe(NAVIGATION_DRAWER_WIDTH);
    expect(info.columns).toBe(4);
    expect(info.contentPadding).toBe(40);
  });

  it('handles exact breakpoint boundaries cleanly', () => {
    expect(getWindowSizeClass(599, 800).widthClass).toBe('compact');
    expect(getWindowSizeClass(600, 800).widthClass).toBe('medium');
    expect(getWindowSizeClass(839, 800).widthClass).toBe('medium');
    expect(getWindowSizeClass(840, 800).widthClass).toBe('expanded');
    expect(getWindowSizeClass(1199, 800).widthClass).toBe('expanded');
    expect(getWindowSizeClass(1200, 800).widthClass).toBe('large');
    expect(getWindowSizeClass(1599, 800).widthClass).toBe('large');
    expect(getWindowSizeClass(1600, 800).widthClass).toBe('extraLarge');
  });
});
