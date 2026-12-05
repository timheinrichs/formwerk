<?php
/**
 * @package Formwerk
 */

declare( strict_types=1 );

namespace Formwerk\Tests\Unit\Submissions;

use Formwerk\Forms\Schema;
use Formwerk\Forms\SpamGuard;
use Formwerk\Submissions\Handler;
use PHPUnit\Framework\TestCase;

final class UrlFieldsTest extends TestCase {

	/**
	 * @return array<int, array<string, mixed>>
	 */
	private function fields(): array {
		return Schema::normalize(
			array(
				array(
					'type'  => 'url',
					'label' => 'Website',
				),
				array(
					'type'  => 'textarea',
					'label' => 'Nachricht',
				),
			)
		)['fields'];
	}

	public function test_a_web_address_field_does_not_count_against_the_link_limit(): void {
		$values = array(
			'website'   => 'https://example.com',
			'nachricht' => 'Mehr unter https://example.org',
		);

		$this->assertSame( SpamGuard::LINKS, SpamGuard::inspect( '', $values, 1 ) );
		$this->assertSame( SpamGuard::OK, SpamGuard::inspect( '', Handler::without_urls( $this->fields(), $values ), 1 ) );
	}

	public function test_web_addresses_are_emptied_for_the_confirmation(): void {
		$values = Handler::without_urls(
			$this->fields(),
			array(
				'website'   => 'https://example.com',
				'nachricht' => 'Hallo',
			),
			true
		);

		$this->assertSame(
			array(
				'website'   => '',
				'nachricht' => 'Hallo',
			),
			$values
		);
		$this->assertFalse( SpamGuard::contains_link( $values ) );
	}
}
