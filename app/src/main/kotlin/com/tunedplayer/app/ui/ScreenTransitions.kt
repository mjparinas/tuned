package com.tunedplayer.app.ui

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.ExitTransition
import androidx.navigation.NavBackStackEntry

/** All navigation, including predictive Back, is immediate rather than using Navigation's animated defaults. */
object ScreenTransitions {
    val enter: EnterTransition = EnterTransition.None
    val exit: ExitTransition = ExitTransition.None

    val enterTransition: AnimatedContentTransitionScope<NavBackStackEntry>.() -> EnterTransition = { enter }
    val exitTransition: AnimatedContentTransitionScope<NavBackStackEntry>.() -> ExitTransition = { exit }

    val predictiveEnterTransition: AnimatedContentTransitionScope<NavBackStackEntry>.(Int) -> EnterTransition = { enter }
    val predictiveExitTransition: AnimatedContentTransitionScope<NavBackStackEntry>.(Int) -> ExitTransition = { exit }
}
