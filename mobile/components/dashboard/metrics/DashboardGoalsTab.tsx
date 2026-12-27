/**
 * @file DashboardGoalsTab.tsx
 * @description Savings Goals & Peer Loans tab panel for the primary dashboard.
 * Coordinates responsive side-by-side or stacked layout for goals and loans (SRP).
 */

import React from 'react';
import { View } from 'react-native';
import { StaggeredView } from '../../primitives/StaggeredView';
import { SavingsGoalsSection, type SavingsGoalItem } from './SavingsGoalsSection';
import { LoansSection } from '../../LoansSection';
import type { LoansSectionProps } from '../../loans/loansTypes';

interface DashboardGoalsTabProps extends LoansSectionProps {
  isAtLeastExpanded: boolean;
  savingsGoals: SavingsGoalItem[];
  onEditGoal: (goal: SavingsGoalItem) => void;
  onDeleteGoal: (goal: SavingsGoalItem) => void;
}

/** Goals & Loans segment view with responsive two-column expansion on wide screens. */
export function DashboardGoalsTab({
  userId,
  colors: c,
  theme,
  currSymbol,
  isStealthMode,
  isLargeScreen,
  isAtLeastExpanded,
  savingsGoals,
  loans,
  loanMetrics,
  expenses,
  setLoans,
  setLoanMetrics,
  onEditGoal,
  onDeleteGoal,
  showAlert,
}: DashboardGoalsTabProps) {
  return (
    <View
      style={
        isAtLeastExpanded
          ? { flexDirection: 'row', alignItems: 'flex-start', gap: 20 }
          : undefined
      }
    >
      <View style={isAtLeastExpanded ? { flex: 1, minWidth: 0 } : undefined}>
        <SavingsGoalsSection
          savingsGoals={savingsGoals}
          colors={c}
          currSymbol={currSymbol}
          isStealthMode={isStealthMode}
          isLargeScreen={isLargeScreen}
          onEditGoal={onEditGoal}
          onDeleteGoal={onDeleteGoal}
        />
      </View>

      <View style={isAtLeastExpanded ? { flex: 1, minWidth: 0 } : undefined}>
        <StaggeredView delay={80} direction="up">
          <LoansSection
            userId={userId}
            currSymbol={currSymbol}
            isStealthMode={isStealthMode}
            isLargeScreen={isLargeScreen}
            colors={c}
            theme={theme}
            loans={loans}
            loanMetrics={loanMetrics}
            expenses={expenses}
            setLoans={setLoans}
            setLoanMetrics={setLoanMetrics}
            showAlert={showAlert}
          />
        </StaggeredView>
      </View>
    </View>
  );
}
