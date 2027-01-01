package com.example.expensetracker.infrastructure.exception.handler;

import com.example.expensetracker.infrastructure.exception.DatabaseUnavailableException;

import org.hibernate.exception.JDBCConnectionException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.dao.TransientDataAccessException;
import org.springframework.transaction.CannotCreateTransactionException;

import java.sql.SQLException;
import java.util.Collections;
import java.util.IdentityHashMap;
import java.util.Set;

/**
 * Cycle-safe, depth-bounded cause-chain inspector for detecting database connectivity failures.
 * Distinguishes real connectivity/transient outages (503) from SQL grammar or schema errors (500).
 */
final class DatabaseCauseInspector {

    static final int MAX_CAUSE_DEPTH = 32;

    private DatabaseCauseInspector() {
    }

    /**
     * Walks {@code throwable} and its cause chain (up to {@link #MAX_CAUSE_DEPTH} links with cycle
     * detection) to find the first database-unavailability exception.
     *
     * @param throwable root or wrapper throwable, may be {@code null}
     * @return matching database-unavailability {@link Exception}, or {@code null} if none found
     */
    static Exception findDatabaseUnavailableCause(Throwable throwable) {
        if (throwable == null) {
            return null;
        }
        Set<Throwable> visited = Collections.newSetFromMap(new IdentityHashMap<>());
        Throwable current = throwable;
        int depth = 0;
        while (current != null && depth < MAX_CAUSE_DEPTH && visited.add(current)) {
            if (isDatabaseUnavailable(current) && current instanceof Exception ex) {
                return ex;
            }
            current = current.getCause();
            depth++;
        }
        return null;
    }

    private static boolean isDatabaseUnavailable(Throwable candidate) {
        if (candidate instanceof DataAccessResourceFailureException
                || candidate instanceof TransientDataAccessException
                || candidate instanceof CannotCreateTransactionException
                || candidate instanceof JDBCConnectionException
                || candidate instanceof DatabaseUnavailableException) {
            return true;
        }
        if (candidate instanceof SQLException sqlEx) {
            return isConnectivitySqlState(sqlEx.getSQLState());
        }
        return false;
    }

    private static boolean isConnectivitySqlState(String sqlState) {
        if (sqlState == null || sqlState.length() < 2) {
            return false;
        }
        // Class 08: Connection Exception; 57Pxx: PostgreSQL shutdown/crash/cannot-connect-now;
        // 53300: too_many_connections.
        return sqlState.startsWith("08")
                || sqlState.startsWith("57P")
                || "53300".equals(sqlState);
    }
}
